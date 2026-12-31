<?php
if (!defined('GOAL_APP')) {
    http_response_code(404);
    exit;
}

// ---------------------------------------------------------------------------
// Database & schema migrations
// ---------------------------------------------------------------------------
function db_connect($config)
{
    mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);
    $conn = new mysqli(
        isset($config['db_host']) ? $config['db_host'] : 'localhost',
        $config['db_user'],
        isset($config['db_pass']) ? $config['db_pass'] : '',
        $config['db_name']
    );
    $conn->set_charset('utf8mb4');
    ensure_schema($conn);
    return $conn;
}

/** One cheap query per request; creates/migrates tables when needed. */
function ensure_schema($conn)
{
    $version = null;
    try {
        $row = $conn->query("SELECT value FROM settings WHERE name = 'schema_version'")->fetch_assoc();
        $version = $row ? (int)$row['value'] : 1; // installs from before versioning
    } catch (mysqli_sql_exception $e) {
        if ($e->getCode() !== 1146) {
            throw $e;
        }
        create_base_schema($conn);
        $version = 1;
    }
    if ($version >= SCHEMA_VERSION) {
        return;
    }
    // One request migrates; the others wait for it and then see the new version.
    $lock = "CONCAT('goals:', LEFT(MD5(DATABASE()), 16))";
    $conn->query("SELECT GET_LOCK($lock, 20)");
    try {
        $row = $conn->query("SELECT value FROM settings WHERE name = 'schema_version'")->fetch_assoc();
        migrate_schema($conn, $row ? (int)$row['value'] : 1);
    } finally {
        $conn->query("SELECT RELEASE_LOCK($lock)");
    }
}

function migrate_schema($conn, $version)
{
    if ($version >= SCHEMA_VERSION) {
        return;
    }
    if ($version < 2) {
        $conn->query('CREATE TABLE IF NOT EXISTS score_log (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            slug VARCHAR(48) NOT NULL,
            kind VARCHAR(10) NOT NULL,
            old_score BIGINT NOT NULL,
            new_score BIGINT NOT NULL,
            actor VARCHAR(10) NOT NULL,
            note VARCHAR(255) NULL,
            reverted TINYINT NOT NULL DEFAULT 0,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            KEY slug_id (slug, id)
        ) DEFAULT CHARSET=utf8mb4');
        $conn->query('CREATE TABLE IF NOT EXISTS slug_aliases (
            old_slug VARCHAR(48) NOT NULL PRIMARY KEY,
            slug VARCHAR(48) NOT NULL
        ) DEFAULT CHARSET=utf8mb4');
        $columns = [];
        $result = $conn->query('SHOW COLUMNS FROM goals');
        while ($c = $result->fetch_assoc()) {
            $columns[$c['Field']] = true;
        }
        $add = [
            'score_updated_at' => 'ADD COLUMN score_updated_at TIMESTAMP NULL DEFAULT NULL',
            'draft_config' => 'ADD COLUMN draft_config MEDIUMTEXT NULL',
            'draft_token' => 'ADD COLUMN draft_token VARCHAR(40) NULL',
            'published' => 'ADD COLUMN published TINYINT NOT NULL DEFAULT 1',
        ];
        $alters = [];
        foreach ($add as $name => $sql) {
            if (!isset($columns[$name])) {
                $alters[] = $sql;
            }
        }
        if ($alters) {
            $conn->query('ALTER TABLE goals ' . implode(', ', $alters));
        }
        $conn->query('UPDATE goals SET score_updated_at = updated_at WHERE score_updated_at IS NULL');
    }
    if ($version < 3) {
        // Lets a client safely re-send an update whose response got lost.
        try {
            $conn->query('ALTER TABLE score_log ADD COLUMN request_id VARCHAR(64) NULL, ADD UNIQUE KEY slug_request (slug, request_id)');
        } catch (mysqli_sql_exception $e) {
            if ($e->getCode() !== 1060) { // column exists: a parallel request migrated first
                throw $e;
            }
        }
    }
    if ($version < 4) {
        add_columns($conn, 'goals', [
            'client_id' => 'INT UNSIGNED NULL',
            'archived' => 'TINYINT NOT NULL DEFAULT 0',
            'deleted_at' => 'TIMESTAMP NULL DEFAULT NULL',
            'revision' => 'INT UNSIGNED NOT NULL DEFAULT 1',   // changes with the design
            'version' => 'INT UNSIGNED NOT NULL DEFAULT 1',    // changes with anything visitors see
            'saved_by' => 'VARCHAR(80) NULL',
        ]);
        add_columns($conn, 'score_log', [
            'team' => 'VARCHAR(40) NULL',
            'actor_name' => 'VARCHAR(80) NULL',
        ]);
        $conn->query('CREATE TABLE IF NOT EXISTS clients (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(120) NOT NULL,
            brand MEDIUMTEXT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) DEFAULT CHARSET=utf8mb4');
        $conn->query('CREATE TABLE IF NOT EXISTS users (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(80) NOT NULL,
            username VARCHAR(40) NOT NULL,
            password_hash VARCHAR(255) NULL,
            role VARCHAR(10) NOT NULL,
            client_id INT UNSIGNED NULL,
            disabled TINYINT NOT NULL DEFAULT 0,
            invite_hash CHAR(64) NULL,
            invite_expires INT UNSIGNED NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY username (username),
            KEY invite_hash (invite_hash)
        ) DEFAULT CHARSET=utf8mb4');
        $conn->query('CREATE TABLE IF NOT EXISTS goal_revisions (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            slug VARCHAR(48) NOT NULL,
            target BIGINT NOT NULL,
            config MEDIUMTEXT NULL,
            author VARCHAR(80) NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            KEY slug_id (slug, id)
        ) DEFAULT CHARSET=utf8mb4');
        $conn->query('CREATE TABLE IF NOT EXISTS feedback (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            slug VARCHAR(48) NOT NULL,
            revision INT UNSIGNED NOT NULL,
            kind VARCHAR(10) NOT NULL,
            author VARCHAR(80) NOT NULL,
            body VARCHAR(1000) NOT NULL,
            resolved TINYINT NOT NULL DEFAULT 0,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            KEY slug_id (slug, id)
        ) DEFAULT CHARSET=utf8mb4');
        $conn->query('CREATE TABLE IF NOT EXISTS activity (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            actor VARCHAR(80) NOT NULL,
            action VARCHAR(20) NOT NULL,
            subject VARCHAR(160) NOT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) DEFAULT CHARSET=utf8mb4');
    }
    set_setting($conn, 'schema_version', (string)SCHEMA_VERSION);
}

/** Adds the columns that are missing, so an interrupted migration can simply run again. */
function add_columns($conn, $table, $columns)
{
    $existing = [];
    $result = $conn->query('SHOW COLUMNS FROM ' . $table);
    while ($c = $result->fetch_assoc()) {
        $existing[$c['Field']] = true;
    }
    $alters = [];
    foreach ($columns as $name => $type) {
        if (!isset($existing[$name])) {
            $alters[] = 'ADD COLUMN ' . $name . ' ' . $type;
        }
    }
    if ($alters) {
        $conn->query('ALTER TABLE ' . $table . ' ' . implode(', ', $alters));
    }
}

function create_base_schema($conn)
{
    $conn->query('CREATE TABLE IF NOT EXISTS goals (
        slug VARCHAR(48) NOT NULL PRIMARY KEY,
        config MEDIUMTEXT NULL,
        score BIGINT NOT NULL DEFAULT 0,
        target BIGINT NOT NULL DEFAULT ' . DEFAULT_TARGET . ',
        editor_password_hash VARCHAR(255) NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) DEFAULT CHARSET=utf8mb4');
    $conn->query('CREATE TABLE IF NOT EXISTS settings (
        name VARCHAR(64) NOT NULL PRIMARY KEY,
        value TEXT NULL
    ) DEFAULT CHARSET=utf8mb4');

    // Legacy single-page install: carry the existing score over as goal "kiyan".
    try {
        $legacy = $conn->query('SELECT score, target FROM kiyan_score WHERE id = 1')->fetch_assoc();
    } catch (mysqli_sql_exception $e) {
        $legacy = null;
    }
    if ($legacy) {
        $stmt = $conn->prepare("INSERT IGNORE INTO goals (slug, config, score, target) VALUES ('kiyan', NULL, ?, ?)");
        $score = (int)$legacy['score'];
        $target = (int)$legacy['target'];
        $stmt->bind_param('ii', $score, $target);
        $stmt->execute();
        set_setting($conn, 'default_goal', 'kiyan');
    }
}

function get_setting($conn, $name)
{
    $stmt = $conn->prepare('SELECT value FROM settings WHERE name = ?');
    $stmt->bind_param('s', $name);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    return $row ? $row['value'] : null;
}

function set_setting($conn, $name, $value)
{
    $stmt = $conn->prepare('REPLACE INTO settings (name, value) VALUES (?, ?)');
    $stmt->bind_param('ss', $name, $value);
    $stmt->execute();
}

const GOAL_COLUMNS = 'slug, config, score, target, editor_password_hash, draft_config, draft_token, published,
    client_id, archived, deleted_at, revision, version, saved_by,
    UNIX_TIMESTAMP(updated_at) AS updated, UNIX_TIMESTAMP(score_updated_at) AS score_updated';

function db_goal($conn, $slug, $lock = false)
{
    if (!$slug) {
        return null;
    }
    $stmt = $conn->prepare('SELECT ' . GOAL_COLUMNS . ' FROM goals WHERE slug = ?' . ($lock ? ' FOR UPDATE' : ''));
    $stmt->bind_param('s', $slug);
    $stmt->execute();
    return $stmt->get_result()->fetch_assoc() ?: null;
}

/** Looks a goal up by its slug or by a former slug (renamed goals keep old links working). Skips the trash. */
function resolve_goal($conn, $slug, $includeDeleted = false)
{
    $goal = find_goal($conn, $slug);
    return $goal && $goal['deleted_at'] !== null && !$includeDeleted ? null : $goal;
}

function find_goal($conn, $slug)
{
    $goal = db_goal($conn, $slug);
    if ($goal || !$slug) {
        return $goal;
    }
    $stmt = $conn->prepare('SELECT slug FROM slug_aliases WHERE old_slug = ?');
    $stmt->bind_param('s', $slug);
    $stmt->execute();
    $alias = $stmt->get_result()->fetch_assoc();
    return $alias ? db_goal($conn, $alias['slug']) : null;
}

function decode_json($text)
{
    return $text === null ? null : json_decode($text, true);
}

function public_goal($row, $useDraft = false)
{
    $config = decode_json($row['config']);
    $target = (int)$row['target'];
    $draft = $useDraft ? decode_json($row['draft_config']) : null;
    if (is_array($draft)) {
        $config = isset($draft['config']) ? $draft['config'] : $config;
        $target = isset($draft['target']) ? (int)$draft['target'] : $target;
    }
    return [
        'slug' => $row['slug'],
        'config' => $config,
        'score' => (int)$row['score'],
        'target' => $target,
        'updatedAt' => (int)$row['updated'],
        'scoreUpdatedAt' => (int)($row['score_updated'] ?: $row['updated']),
        'isDraft' => $useDraft,
        'revision' => (int)$row['revision'],
        'version' => (int)$row['version'],
    ];
}

function studio_goal($row)
{
    $goal = public_goal($row);
    $draft = decode_json($row['draft_config']);
    $draft = decode_json($row['draft_config']);
    if (is_array($draft)) {
        $draft['passwordChanged'] = array_key_exists('editorHash', $draft);
        unset($draft['editorHash']);
    }
    $goal['draft'] = is_array($draft) ? $draft : null;
    $goal['draftToken'] = $row['draft_token'];
    $goal['published'] = (bool)$row['published'];
    $goal['clientId'] = $row['client_id'] === null ? null : (int)$row['client_id'];
    $goal['savedBy'] = $row['saved_by'];
    $goal['hasEditorPassword'] = !empty($row['editor_password_hash']);
    return $goal;
}

function log_score($conn, $slug, $kind, $old, $new, $auth, $note, $team = null, $requestId = null)
{
    $stmt = $conn->prepare('INSERT INTO score_log (slug, kind, old_score, new_score, actor, actor_name, note, team, request_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    $actor = is_studio($auth) ? 'platform' : 'editor';
    $stmt->bind_param('ssiisssss', $slug, $kind, $old, $new, $actor, $auth['name'], $note, $team, $requestId);
    $stmt->execute();
    return $conn->insert_id;
}

function set_score($conn, $slug, $score)
{
    $stmt = $conn->prepare('UPDATE goals SET score = ?, score_updated_at = CURRENT_TIMESTAMP, version = version + 1 WHERE slug = ?');
    $stmt->bind_param('is', $score, $slug);
    $stmt->execute();
}

/** Keeps the published design so it can be brought back later. */
function save_revision($conn, $slug, $target, $config, $author)
{
    $stmt = $conn->prepare('INSERT INTO goal_revisions (slug, target, config, author) VALUES (?, ?, ?, ?)');
    $stmt->bind_param('siss', $slug, $target, $config, $author);
    $stmt->execute();
    $stmt = $conn->prepare('SELECT id FROM goal_revisions WHERE slug = ? ORDER BY id DESC LIMIT 1 OFFSET ' . REVISIONS_KEPT);
    $stmt->bind_param('s', $slug);
    $stmt->execute();
    $old = $stmt->get_result()->fetch_assoc();
    if ($old) {
        $stmt = $conn->prepare('DELETE FROM goal_revisions WHERE slug = ? AND id <= ?');
        $stmt->bind_param('si', $slug, $old['id']);
        $stmt->execute();
    }
}

/** The home page must not point at an archived or deleted goal. */
function replace_default_goal($conn, $slug)
{
    if (get_setting($conn, 'default_goal') !== $slug) {
        return;
    }
    $next = $conn->query('SELECT slug FROM goals WHERE published = 1 AND archived = 0 AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1')->fetch_assoc();
    set_setting($conn, 'default_goal', $next ? $next['slug'] : '');
}

/** Who did what in the studio. Score changes have their own log. */
function log_activity($conn, $auth, $action, $subject)
{
    $actor = $auth['name'] ?: '-';
    $subject = clip((string)$subject, 160);
    $stmt = $conn->prepare('INSERT INTO activity (actor, action, subject) VALUES (?, ?, ?)');
    $stmt->bind_param('sss', $actor, $action, $subject);
    $stmt->execute();
    $conn->query('DELETE FROM activity WHERE id <= ' . ((int)$conn->insert_id - 5000));
}
