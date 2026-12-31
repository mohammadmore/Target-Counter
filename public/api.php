<?php
/**
 * Goal platform API (PHP 7.4+ / MySQL, mysqlnd). Code shared with index.php is in app/.
 *
 * Public
 *   GET  api.php?platform               -> studio profile {logoLight, logoDark, contacts[]}
 *   GET  api.php?goal=<slug>[&draft=<token>][&since=<tag>]
 *        -> {slug, config, score, target, …, teams, trend, platform, tag}, or {unchanged:true} when tag still matches
 *        (no slug = default goal; renamed slugs resolve through aliases;
 *         unpublished goals and drafts need the draft preview token)
 *   POST login {username?, password, goal?, remember?}
 *        no username: the owner password, or the goal's shared editor password
 *   POST inviteInfo | acceptInvite {token, password}
 *   POST feedbackList | feedback {goal, draft, kind: comment|approve, author, body, revision}   (draft link token or access)
 *
 * Anyone who may record scores on the goal (studio, the client's people, the goal password)
 *   POST update  {goal, mode:"add", amount, team?, note?, actorName?, requestId?}
 *                {goal, mode:"set", score, expectedScore?, note?, requestId?}   ("target" from the studio only)
 *        a repeated requestId is recorded only once (safe retries); expectedScore → 409 score_changed
 *   POST history {goal} | undo {goal, entryId} | report {goal, from?, to?}
 *
 * Signed-in accounts
 *   POST me | changePassword {current, password} | list | listUsers | saveUser | inviteUser {id} | deleteUser {id}
 *        a client's people only see their own client; roles: app/people.php
 *
 * Studio (owner, admin, designer)
 *   POST get {goal} | save {originalSlug?, slug, config, target, publish, expectedRevision?, clientId?, score?, expectedScore?, editorPassword?}
 *        publish=false stores a draft (live page, address included, unchanged); expectedRevision → 409 design_changed
 *   POST discardDraft | delete (to trash) | restore | archive {goal, archived} | setDefault {goal}
 *   POST activity | revisions {goal} | revision {goal, id} | resolveFeedback {id, resolved}
 *   POST listClients | saveClient {id?, name?, brand?} | deleteClient {id}
 *   POST multipart/form-data action=upload kind=image|font file=<file>
 * Admins only: purge {goal} | savePlatform {profile}
 *
 * Secrets live in kiyan-config.php (see server/kiyan-config.example.php).
 */
define('GOAL_APP', 1);
foreach (['helpers', 'db', 'auth', 'people', 'reports', 'uploads'] as $part) {
    require __DIR__ . '/app/' . $part . '.php';
}

ini_set('display_errors', '0'); // a PHP warning in the output would break the JSON
header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store, max-age=0');
header('X-Content-Type-Options: nosniff');

$config = load_config();
if (!$config) {
    fail(500, 'not_configured');
}

// CORS only for an explicit allow-list (same-origin needs nothing).
$origin = isset($_SERVER['HTTP_ORIGIN']) ? $_SERVER['HTTP_ORIGIN'] : '';
$allowedOrigins = isset($config['allowed_origins']) && is_array($config['allowed_origins']) ? $config['allowed_origins'] : [];
if ($origin !== '' && in_array($origin, $allowedOrigins, true)) {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Authorization');
    header('Vary: Origin');
}

$method = isset($_SERVER['REQUEST_METHOD']) ? $_SERVER['REQUEST_METHOD'] : 'GET';
if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

// ---------------------------------------------------------------------------
// Routing
// ---------------------------------------------------------------------------
try {
    if ($method === 'GET') {
        $conn = db_connect($config);
        if (isset($_GET['platform'])) {
            respond(200, platform_profile($conn));
        }
        $slug = isset($_GET['goal']) && $_GET['goal'] !== '' ? read_slug($_GET['goal']) : get_setting($conn, 'default_goal');
        $row = resolve_goal($conn, $slug);
        if (!$row) {
            fail(404, 'not_found');
        }
        $draftToken = isset($_GET['draft']) ? (string)$_GET['draft'] : '';
        $previewing = $draftToken !== '' && !empty($row['draft_token']) && hash_equals($row['draft_token'], $draftToken);
        if (!$row['published'] && !$previewing) {
            fail(404, 'not_found');
        }
        $platform = platform_profile($conn);
        $tag = $row['version'] . '-' . $row['slug'] . '-' . substr(md5(json_encode($platform)), 0, 8) . ($previewing ? '-draft' : '');
        if (isset($_GET['since']) && $_GET['since'] === $tag) {
            respond(200, ['unchanged' => true]);
        }
        $goal = public_goal($row, $previewing);
        $goal['teams'] = feature_on($goal['config'], 'teams', true) && team_ids($goal['config']) ? team_totals($conn, $row['slug']) : [];
        $goal['trend'] = feature_on($goal['config'], 'trend') ? score_trend($conn, $config, $row['slug']) : [];
        respond(200, $goal + ['platform' => $platform, 'tag' => $tag]);
    }

    if ($method !== 'POST') {
        fail(405, 'method_not_allowed');
    }

    $contentType = isset($_SERVER['CONTENT_TYPE']) ? $_SERVER['CONTENT_TYPE'] : '';

    if (stripos($contentType, 'multipart/form-data') === 0) {
        if ((isset($_POST['action']) ? $_POST['action'] : '') !== 'upload') {
            fail(400, 'invalid_action');
        }
        $conn = db_connect($config);
        require_studio($config, $conn);
        handle_upload();
    }

    if (stripos($contentType, 'application/json') !== 0) {
        fail(415, 'unsupported_media_type');
    }
    $data = json_decode((string)file_get_contents('php://input'), true);
    if (!is_array($data)) {
        fail(400, 'invalid_request');
    }
    $action = isset($data['action']) ? $data['action'] : '';
    $conn = db_connect($config);

    switch ($action) {
        case 'login':
            if (!throttle_reserve()) {
                fail(429, 'too_many_attempts');
            }
            $password = isset($data['password']) ? $data['password'] : '';
            $ttl = !empty($data['remember']) ? REMEMBER_TTL : TOKEN_TTL;
            $scope = null;
            $marker = null;
            $username = strtolower(text_field($data, 'username', 40));
            $user = null;
            if ($username !== '') {
                $user = db_user_by($conn, 'username', $username);
                if ($user && !$user['disabled'] && is_string($password) && password_verify($password, (string)$user['password_hash'])) {
                    $scope = 'user:' . $user['id'];
                    $marker = $user['password_hash'];
                }
            } elseif (check_platform_password($config, $password)) {
                $scope = 'platform';
                $marker = platform_marker($config);
            } elseif (isset($data['goal']) && ($goal = resolve_goal($conn, read_slug($data['goal'])))) {
                if (!empty($goal['editor_password_hash']) && is_string($password) && $password !== ''
                    && password_verify($password, $goal['editor_password_hash'])) {
                    $scope = 'goal:' . $goal['slug'];
                    $marker = $goal['editor_password_hash'];
                }
            }
            if ($scope === null) {
                sleep(1);
                fail(401, 'invalid_password');
            }
            throttle_release($scope === 'platform');
            list($token, $exp) = issue_token($config, $scope, $marker, $ttl);
            respond(200, ['token' => $token, 'expiresAt' => $exp, 'scope' => strpos($scope, 'goal:') === 0 ? 'editor' : 'platform']);

        case 'update':
            $goal = resolve_goal($conn, read_slug(isset($data['goal']) ? $data['goal'] : null));
            if (!$goal) {
                fail(404, 'not_found');
            }
            $slug = $goal['slug'];
            $auth = require_goal_access($config, $conn, $goal);
            if ($auth['role'] === 'goal') {
                $auth['name'] = text_field($data, 'actorName', 80) ?: null; // shared password: they say who they are
            }
            $note = read_note($data);
            $team = null;
            $mode = isset($data['mode']) ? $data['mode'] : 'set';

            $requestId = isset($data['requestId']) ? $data['requestId'] : null;
            if ($requestId !== null && (!is_string($requestId) || !preg_match('/^[A-Za-z0-9-]{8,64}$/D', $requestId))) {
                fail(400, 'invalid_request');
            }

            if (array_key_exists('target', $data) && !is_studio($auth)) {
                fail(403, 'forbidden'); // only the studio may move the goalposts
            }

            $conn->begin_transaction();
            $goal = db_goal($conn, $slug, true);
            $old = (int)$goal['score'];
            $target = (int)$goal['target'];

            // Already recorded (the first response was lost): answer as if it just succeeded.
            if ($requestId !== null) {
                $stmt = $conn->prepare('SELECT id FROM score_log WHERE slug = ? AND request_id = ?');
                $stmt->bind_param('ss', $slug, $requestId);
                $stmt->execute();
                $done = $stmt->get_result()->fetch_assoc();
                if ($done) {
                    $conn->commit();
                    respond(200, public_goal($goal) + ['entryId' => (int)$done['id']]);
                }
            }

            if (array_key_exists('target', $data)) {
                $target = read_int($data['target'], 1, MAX_VALUE);
                if ($target === null) {
                    $conn->rollback();
                    fail(400, 'invalid_target');
                }
            }

            if ($mode === 'add') {
                $amount = read_int(isset($data['amount']) ? $data['amount'] : null, -MAX_VALUE, MAX_VALUE);
                if ($amount === null || $amount === 0) {
                    $conn->rollback();
                    fail(400, 'invalid_score');
                }
                if (isset($data['team']) && $data['team'] !== '') {
                    if (!in_array($data['team'], team_ids(decode_json($goal['config'])), true)) {
                        $conn->rollback();
                        fail(400, 'invalid_team');
                    }
                    $team = $data['team'];
                }
                $new = $old + $amount;
                $kind = 'add';
            } elseif ($mode === 'set') {
                $new = read_int(isset($data['score']) ? $data['score'] : null, 0, MAX_VALUE);
                if ($new === null) {
                    $conn->rollback();
                    fail(400, 'invalid_score');
                }
                if (array_key_exists('expectedScore', $data) && $data['expectedScore'] !== null && (int)$data['expectedScore'] !== $old) {
                    $conn->rollback();
                    fail(409, 'score_changed', ['current' => $old]);
                }
                $kind = 'set';
            } else {
                $conn->rollback();
                fail(400, 'invalid_request');
            }

            if ($new < 0) {
                $conn->rollback();
                fail(400, 'below_zero', ['current' => $old]);
            }
            if ($new > MAX_VALUE) {
                $conn->rollback();
                fail(400, 'invalid_score', ['current' => $old]);
            }
            if ($target !== (int)$goal['target']) {
                $stmt = $conn->prepare('UPDATE goals SET target = ?, version = version + 1 WHERE slug = ?');
                $stmt->bind_param('is', $target, $slug);
                $stmt->execute();
            }
            $entryId = null;
            if ($new !== $old) {
                set_score($conn, $slug, $new);
                $entryId = log_score($conn, $slug, $kind, $old, $new, $auth, $note, $team, $requestId);
            }
            $conn->commit();
            respond(200, public_goal(db_goal($conn, $slug)) + ['entryId' => $entryId]);

        case 'history':
            $goal = resolve_goal($conn, read_slug(isset($data['goal']) ? $data['goal'] : null));
            if (!$goal) {
                fail(404, 'not_found');
            }
            require_goal_access($config, $conn, $goal);
            $entries = score_entries($conn, $config, $goal['slug'], HISTORY_LIMIT);
            $latest = $entries ? $entries[0] : null;
            $undoable = $latest && $latest['kind'] !== 'undo' && !$latest['reverted'] && $latest['newScore'] === (int)$goal['score'] ? $latest['id'] : null;
            respond(200, ['entries' => $entries, 'undoableId' => $undoable]);

        case 'undo':
            $goal = resolve_goal($conn, read_slug(isset($data['goal']) ? $data['goal'] : null));
            if (!$goal) {
                fail(404, 'not_found');
            }
            $slug = $goal['slug'];
            $auth = require_goal_access($config, $conn, $goal);
            $entryId = read_int(isset($data['entryId']) ? $data['entryId'] : null, 1, PHP_INT_MAX);
            $conn->begin_transaction();
            $goal = db_goal($conn, $slug, true);
            $stmt = $conn->prepare('SELECT id, kind, old_score, new_score, reverted, team FROM score_log WHERE slug = ? ORDER BY id DESC LIMIT 1');
            $stmt->bind_param('s', $slug);
            $stmt->execute();
            $latest = $stmt->get_result()->fetch_assoc();
            if (!$latest || (int)$latest['id'] !== $entryId || $latest['kind'] === 'undo' || $latest['reverted']
                || (int)$latest['new_score'] !== (int)$goal['score']) {
                $conn->rollback();
                fail(409, 'cannot_undo', ['current' => (int)$goal['score']]);
            }
            $restored = (int)$latest['old_score'];
            set_score($conn, $slug, $restored);
            $stmt = $conn->prepare('UPDATE score_log SET reverted = 1 WHERE id = ?');
            $stmt->bind_param('i', $entryId);
            $stmt->execute();
            log_score($conn, $slug, 'undo', (int)$goal['score'], $restored, $auth, '#' . $entryId, $latest['team']);
            $conn->commit();
            respond(200, public_goal(db_goal($conn, $slug)));

        case 'report':
            $goal = resolve_goal($conn, read_slug(isset($data['goal']) ? $data['goal'] : null));
            if (!$goal) {
                fail(404, 'not_found');
            }
            require_goal_access($config, $conn, $goal);
            $entries = score_entries($conn, $config, $goal['slug'], REPORT_LIMIT, read_day($data, 'from'), read_day($data, 'to'));
            respond(200, [
                'goal' => public_goal($goal),
                'entries' => $entries,
                'truncated' => count($entries) === REPORT_LIMIT,
                'teams' => team_totals($conn, $goal['slug']),
                'trend' => score_trend($conn, $config, $goal['slug']),
            ]);

        case 'me':
            $auth = require_account($config, $conn);
            $client = $auth['client'] ? db_row($conn, 'clients', $auth['client']) : null;
            respond(200, ['role' => $auth['role'], 'name' => $auth['name'], 'clientId' => $auth['client'], 'clientName' => $client ? $client['name'] : null]);

        case 'changePassword':
            $auth = require_account($config, $conn);
            $user = $auth['id'] ? db_user($conn, $auth['id']) : null;
            if (!$user) {
                fail(403, 'forbidden'); // the owner's password lives in kiyan-config.php
            }
            if (!throttle_reserve()) {
                fail(429, 'too_many_attempts');
            }
            if (!isset($data['current']) || !is_string($data['current']) || !password_verify($data['current'], $user['password_hash'])) {
                sleep(1);
                fail(401, 'invalid_password');
            }
            throttle_release(false);
            set_user_password($conn, $auth['id'], isset($data['password']) ? $data['password'] : null);
            respond(200, login_result($config, db_user($conn, $auth['id']), TOKEN_TTL));

        case 'inviteInfo':
            $user = invited_user($conn, $data);
            respond(200, ['name' => $user['name'], 'username' => $user['username']]);

        case 'acceptInvite':
            $user = invited_user($conn, $data);
            set_user_password($conn, (int)$user['id'], isset($data['password']) ? $data['password'] : null);
            respond(200, login_result($config, db_user($conn, (int)$user['id']), REMEMBER_TTL));

        case 'listUsers':
            $auth = require_account($config, $conn);
            respond(200, ['users' => list_users($conn, $auth), 'roles' => manageable_roles($auth)]);

        case 'saveUser':
            $auth = require_account($config, $conn);
            $saved = save_user($conn, $auth, $data);
            log_activity($conn, $auth, isset($data['id']) ? 'editUser' : 'addUser', $saved['user']['name']);
            respond(200, $saved);

        case 'inviteUser':
            $auth = require_account($config, $conn);
            $user = managed_user($conn, $auth, $data);
            log_activity($conn, $auth, 'inviteUser', $user['name']);
            respond(200, ['invite' => create_invite($conn, (int)$user['id'])]);

        case 'deleteUser':
            $auth = require_account($config, $conn);
            $user = managed_user($conn, $auth, $data);
            log_activity($conn, $auth, 'deleteUser', $user['name']);
            $stmt = $conn->prepare('DELETE FROM users WHERE id = ?');
            $stmt->bind_param('i', $user['id']);
            $stmt->execute();
            respond(200, ['ok' => true]);

        case 'activity':
            require_studio($config, $conn);
            $items = [];
            $result = $conn->query('SELECT id, actor, action, subject, UNIX_TIMESTAMP(created_at) AS at FROM activity ORDER BY id DESC LIMIT ' . ACTIVITY_LIMIT);
            while ($r = $result->fetch_assoc()) {
                $items[] = ['id' => (int)$r['id'], 'actor' => $r['actor'], 'action' => $r['action'], 'subject' => $r['subject'], 'at' => (int)$r['at']];
            }
            respond(200, ['items' => $items]);

        case 'listClients':
            require_studio($config, $conn);
            respond(200, ['clients' => list_clients($conn)]);

        case 'saveClient':
            $auth = require_studio($config, $conn);
            $client = save_client($conn, $data);
            log_activity($conn, $auth, 'client', $client['name']);
            respond(200, $client);

        case 'deleteClient':
            $auth = require_studio($config, $conn);
            $id = (int)read_int(isset($data['id']) ? $data['id'] : null, 1, PHP_INT_MAX);
            $client = db_row($conn, 'clients', $id);
            delete_client($conn, $id);
            log_activity($conn, $auth, 'deleteClient', $client ? $client['name'] : '');
            respond(200, ['ok' => true]);

        case 'feedbackList':
            $goal = feedback_goal($config, $conn, $data);
            respond(200, ['items' => list_feedback($conn, $goal['slug'])]);

        case 'feedback':
            $goal = feedback_goal($config, $conn, $data);
            $kind = isset($data['kind']) && $data['kind'] === 'approve' ? 'approve' : 'comment';
            $author = text_field($data, 'author', 80);
            $body = text_field($data, 'body', 1000);
            if ($author === '') {
                fail(400, 'name_required');
            }
            if ($kind === 'comment' && $body === '') {
                fail(400, 'invalid_request');
            }
            // They must be approving the design they are looking at.
            if ($kind === 'approve' && (!isset($data['revision']) || (int)$data['revision'] !== (int)$goal['revision'])) {
                fail(409, 'design_changed');
            }
            $stmt = $conn->prepare('SELECT COUNT(*) FROM feedback WHERE slug = ?');
            $stmt->bind_param('s', $goal['slug']);
            $stmt->execute();
            if ((int)$stmt->get_result()->fetch_row()[0] >= FEEDBACK_LIMIT) {
                fail(429, 'too_many_attempts');
            }
            $stmt = $conn->prepare('INSERT INTO feedback (slug, revision, kind, author, body) VALUES (?, ?, ?, ?, ?)');
            $stmt->bind_param('sisss', $goal['slug'], $goal['revision'], $kind, $author, $body);
            $stmt->execute();
            log_activity($conn, ['name' => $author], $kind, $goal['slug']);
            respond(200, ['items' => list_feedback($conn, $goal['slug'])]);

        case 'resolveFeedback':
            require_studio($config, $conn);
            $id = (int)read_int(isset($data['id']) ? $data['id'] : null, 1, PHP_INT_MAX);
            $resolved = empty($data['resolved']) ? 0 : 1;
            $stmt = $conn->prepare('UPDATE feedback SET resolved = ? WHERE id = ?');
            $stmt->bind_param('ii', $resolved, $id);
            $stmt->execute();
            respond(200, ['ok' => true]);

        case 'list':
            $auth = require_account($config, $conn);
            $studio = is_studio($auth);
            $goals = [];
            $result = $conn->query('SELECT ' . GOAL_COLUMNS . ",
                (SELECT COUNT(*) FROM feedback f WHERE f.slug = goals.slug AND f.kind = 'comment' AND f.resolved = 0) AS comments,
                (SELECT MAX(f.revision) FROM feedback f WHERE f.slug = goals.slug AND f.kind = 'approve') AS approved
                FROM goals ORDER BY updated_at DESC");
            while ($row = $result->fetch_assoc()) {
                $draft = decode_json($row['draft_config']);
                $canReview = $auth['role'] !== 'editor' && (is_array($draft) || !$row['published']);
                if (!$studio && (!can_edit_score($auth, $row) || $row['deleted_at'] !== null || $row['archived'] || (!$row['published'] && !$canReview))) {
                    continue;
                }
                $cfg = decode_json($row['config']);
                $name = is_array($draft) && isset($draft['config']['name']) ? $draft['config']['name'] : (isset($cfg['name']) ? $cfg['name'] : null);
                $goals[] = [
                    'slug' => $row['slug'],
                    'name' => is_string($name) ? $name : null,
                    'score' => (int)$row['score'],
                    'target' => (int)$row['target'],
                    'schedule' => isset($cfg['schedule']) ? $cfg['schedule'] : null,
                    'updatedAt' => (int)$row['updated'],
                    'scoreUpdatedAt' => (int)($row['score_updated'] ?: $row['updated']),
                    'hasEditorPassword' => !empty($row['editor_password_hash']),
                    'hasDraft' => is_array($draft),
                    'draftToken' => $canReview ? $row['draft_token'] : null,
                    'published' => (bool)$row['published'],
                    'clientId' => $row['client_id'] === null ? null : (int)$row['client_id'],
                    'archived' => (bool)$row['archived'],
                    'deleted' => $row['deleted_at'] !== null,
                    'savedBy' => $studio ? $row['saved_by'] : null,
                    'comments' => (int)$row['comments'],
                    'approved' => $row['approved'] !== null && (int)$row['approved'] === (int)$row['revision'],
                ];
            }
            respond(200, [
                'goals' => $goals,
                'clients' => $studio ? list_clients($conn) : [],
                'defaultGoal' => get_setting($conn, 'default_goal'),
                'platform' => platform_profile($conn),
            ]);

        case 'get':
            require_studio($config, $conn);
            $row = resolve_goal($conn, read_slug(isset($data['goal']) ? $data['goal'] : null));
            if (!$row) {
                fail(404, 'not_found');
            }
            respond(200, studio_goal($row));

        case 'revisions':
            require_studio($config, $conn);
            $slug = read_slug(isset($data['goal']) ? $data['goal'] : null);
            $stmt = $conn->prepare('SELECT id, author, target, UNIX_TIMESTAMP(created_at) AS at FROM goal_revisions WHERE slug = ? ORDER BY id DESC');
            $stmt->bind_param('s', $slug);
            $stmt->execute();
            $result = $stmt->get_result();
            $items = [];
            while ($r = $result->fetch_assoc()) {
                $items[] = ['id' => (int)$r['id'], 'author' => $r['author'], 'target' => (int)$r['target'], 'at' => (int)$r['at']];
            }
            respond(200, ['items' => $items]);

        case 'revision':
            require_studio($config, $conn);
            $row = db_row($conn, 'goal_revisions', (int)read_int(isset($data['id']) ? $data['id'] : null, 1, PHP_INT_MAX));
            if (!$row || $row['slug'] !== read_slug(isset($data['goal']) ? $data['goal'] : null)) {
                fail(404, 'not_found');
            }
            respond(200, ['config' => decode_json($row['config']), 'target' => (int)$row['target']]);

        case 'save':
            $auth = require_studio($config, $conn);
            $slug = read_slug(isset($data['slug']) ? $data['slug'] : null);
            if (!$slug) {
                fail(400, 'invalid_slug');
            }
            $original = isset($data['originalSlug']) && $data['originalSlug'] !== null ? read_slug($data['originalSlug']) : null;
            if (!isset($data['config']) || !is_array($data['config'])) {
                fail(400, 'invalid_config');
            }
            $target = read_int(isset($data['target']) ? $data['target'] : null, 1, MAX_VALUE);
            if ($target === null) {
                fail(400, 'invalid_target');
            }
            $publish = !array_key_exists('publish', $data) || !empty($data['publish']);
            $configJson = json_encode($data['config'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            if ($configJson === false || strlen($configJson) > MAX_CONFIG_BYTES) {
                fail(400, 'invalid_config');
            }

            $conn->begin_transaction();
            $existing = $original ? db_goal($conn, $original, true) : null;
            if ($original && (!$existing || $existing['deleted_at'] !== null)) {
                $conn->rollback();
                fail(404, 'not_found');
            }
            if ($slug !== $original && db_goal($conn, $slug)) {
                $conn->rollback();
                fail(409, 'slug_taken');
            }

            if ($existing && isset($data['expectedRevision']) && (int)$data['expectedRevision'] !== (int)$existing['revision']) {
                $conn->rollback();
                fail(409, 'design_changed', ['by' => $existing['saved_by']]);
            }
            $clientId = $existing && $existing['client_id'] !== null ? (int)$existing['client_id'] : null;
            if (array_key_exists('clientId', $data)) {
                $clientId = $data['clientId'] === null ? null : read_int($data['clientId'], 1, PHP_INT_MAX);
                if ($data['clientId'] !== null && (!$clientId || !db_row($conn, 'clients', $clientId))) {
                    $conn->rollback();
                    fail(400, 'client_required');
                }
            }

            // Score: only touched when explicitly sent, guarded against concurrent edits.
            $oldScore = $existing ? (int)$existing['score'] : 0;
            $score = $oldScore;
            if (array_key_exists('score', $data) && $data['score'] !== null) {
                $score = read_int($data['score'], 0, MAX_VALUE);
                if ($score === null) {
                    $conn->rollback();
                    fail(400, 'invalid_score');
                }
                if ($existing && array_key_exists('expectedScore', $data) && $data['expectedScore'] !== null && (int)$data['expectedScore'] !== $oldScore) {
                    $conn->rollback();
                    fail(409, 'score_changed', ['current' => $oldScore]);
                }
            }

            // A password chosen in an earlier draft goes live with this publish.
            $pending = $existing ? decode_json($existing['draft_config']) : null;
            $passwordChanged = is_array($pending) && array_key_exists('editorHash', $pending);
            $hash = $passwordChanged ? $pending['editorHash'] : ($existing ? $existing['editor_password_hash'] : null);
            if (array_key_exists('editorPassword', $data)) {
                if ($data['editorPassword'] === null) {
                    $hash = null;
                    $passwordChanged = true;
                } elseif (is_string($data['editorPassword']) && $data['editorPassword'] !== '') {
                    $len = function_exists('mb_strlen') ? mb_strlen($data['editorPassword']) : strlen($data['editorPassword']);
                    if ($len < 6) {
                        $conn->rollback();
                        fail(400, 'weak_password');
                    }
                    $hash = password_hash($data['editorPassword'], PASSWORD_DEFAULT);
                    $passwordChanged = true;
                }
            }

            $draftToken = $existing && $existing['draft_token'] ? $existing['draft_token'] : bin2hex(random_bytes(12));
            if ($publish) {
                $liveConfig = $configJson;
                $draftJson = null;
                $published = 1;
            } else {
                $liveConfig = $existing ? $existing['config'] : $configJson;
                $target = $existing ? (int)$existing['target'] : $target;
                $draft = ['config' => $data['config'], 'target' => (int)$data['target'], 'slug' => $slug];
                $published = $existing ? (int)$existing['published'] : 0;
                if ($published) {
                    if ($passwordChanged) {
                        $draft['editorHash'] = $hash;
                    }
                    $hash = $existing['editor_password_hash'];
                    $slug = $original; // the new address goes live with the publish, not before
                }
                $draftJson = json_encode($draft, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            }

            if ($existing) {
                $stmt = $conn->prepare('UPDATE goals SET slug = ?, config = ?, target = ?, editor_password_hash = ?, draft_config = ?, draft_token = ?, published = ?, client_id = ?, saved_by = ?,
                    revision = revision + 1, version = version + 1 WHERE slug = ?');
                $stmt->bind_param('ssisssiiss', $slug, $liveConfig, $target, $hash, $draftJson, $draftToken, $published, $clientId, $auth['name'], $original);
                $stmt->execute();
                if ($slug !== $original) {
                    // Old links keep working: alias old → new, and re-point older aliases.
                    $stmt = $conn->prepare('DELETE FROM slug_aliases WHERE old_slug = ?');
                    $stmt->bind_param('s', $slug);
                    $stmt->execute();
                    $stmt = $conn->prepare('UPDATE slug_aliases SET slug = ? WHERE slug = ?');
                    $stmt->bind_param('ss', $slug, $original);
                    $stmt->execute();
                    $stmt = $conn->prepare('REPLACE INTO slug_aliases (old_slug, slug) VALUES (?, ?)');
                    $stmt->bind_param('ss', $original, $slug);
                    $stmt->execute();
                    foreach (['score_log', 'goal_revisions', 'feedback'] as $table) {
                        $stmt = $conn->prepare('UPDATE ' . $table . ' SET slug = ? WHERE slug = ?');
                        $stmt->bind_param('ss', $slug, $original);
                        $stmt->execute();
                    }
                    if (get_setting($conn, 'default_goal') === $original) {
                        set_setting($conn, 'default_goal', $slug);
                    }
                }
            } else {
                $stmt = $conn->prepare('DELETE FROM slug_aliases WHERE old_slug = ?');
                $stmt->bind_param('s', $slug);
                $stmt->execute();
                $zero = 0;
                $stmt = $conn->prepare('INSERT INTO goals (slug, config, score, target, editor_password_hash, draft_config, draft_token, published, client_id, saved_by, score_updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)');
                $stmt->bind_param('ssiisssiis', $slug, $liveConfig, $zero, $target, $hash, $draftJson, $draftToken, $published, $clientId, $auth['name']);
                $stmt->execute();
            }
            if ($score !== $oldScore || (!$existing && $score > 0)) {
                set_score($conn, $slug, $score);
                log_score($conn, $slug, 'set', $oldScore, $score, $auth, 'studio');
            }
            if ($publish) {
                save_revision($conn, $slug, $target, $liveConfig, $auth['name']);
            }
            log_activity($conn, $auth, $publish ? 'publish' : 'draft', $slug);
            if ($published && !get_setting($conn, 'default_goal')) {
                set_setting($conn, 'default_goal', $slug);
            }
            $conn->commit();
            respond(200, studio_goal(db_goal($conn, $slug)));

        case 'discardDraft':
            $auth = require_studio($config, $conn);
            $row = resolve_goal($conn, read_slug(isset($data['goal']) ? $data['goal'] : null));
            if (!$row) {
                fail(404, 'not_found');
            }
            log_activity($conn, $auth, 'discardDraft', $row['slug']);
            $stmt = $conn->prepare('UPDATE goals SET draft_config = NULL, revision = revision + 1, version = version + 1 WHERE slug = ?');
            $stmt->bind_param('s', $row['slug']);
            $stmt->execute();
            respond(200, studio_goal(db_goal($conn, $row['slug'])));

        case 'archive':
        case 'delete':
        case 'restore':
            $auth = require_studio($config, $conn);
            $row = db_goal($conn, read_slug(isset($data['goal']) ? $data['goal'] : null));
            if (!$row) {
                fail(404, 'not_found');
            }
            $archived = $action === 'archive' ? (empty($data['archived']) ? 0 : 1) : (int)$row['archived'];
            $deleted = $action === 'delete' ? 1 : ($action === 'restore' ? 0 : (int)($row['deleted_at'] !== null));
            $stmt = $conn->prepare('UPDATE goals SET archived = ?, deleted_at = IF(? = 1, CURRENT_TIMESTAMP, NULL), version = version + 1 WHERE slug = ?');
            $stmt->bind_param('iis', $archived, $deleted, $row['slug']);
            $stmt->execute();
            log_activity($conn, $auth, $action === 'archive' && !$archived ? 'unarchive' : $action, $row['slug']);
            if ($archived || $deleted) {
                replace_default_goal($conn, $row['slug']);
            }
            respond(200, ['ok' => true]);

        case 'purge':
            $auth = require_admin($config, $conn);
            $row = db_goal($conn, read_slug(isset($data['goal']) ? $data['goal'] : null));
            if (!$row || $row['deleted_at'] === null) {
                fail(404, 'not_found'); // only from the trash
            }
            log_activity($conn, $auth, 'purge', $row['slug']);
            $conn->begin_transaction();
            foreach (['goals', 'slug_aliases', 'score_log', 'goal_revisions', 'feedback'] as $table) {
                $stmt = $conn->prepare('DELETE FROM ' . $table . ' WHERE slug = ?');
                $stmt->bind_param('s', $row['slug']);
                $stmt->execute();
            }
            $conn->commit();
            respond(200, ['ok' => true]);

        case 'savePlatform':
            require_admin($config, $conn);
            if (!isset($data['profile']) || !is_array($data['profile'])) {
                fail(400, 'invalid_request');
            }
            $profile = sanitize_profile($data['profile']);
            set_setting($conn, 'platform_profile', json_encode($profile, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
            respond(200, $profile);

        case 'setDefault':
            require_studio($config, $conn);
            $row = resolve_goal($conn, read_slug(isset($data['goal']) ? $data['goal'] : null));
            if (!$row || !$row['published'] || $row['archived']) {
                fail(404, 'not_found');
            }
            set_setting($conn, 'default_goal', $row['slug']);
            respond(200, ['ok' => true]);
    }

    fail(400, 'invalid_action');
} catch (Throwable $e) {
    error_log('goal api: ' . $e->getMessage());
    fail(500, 'server_error');
}
