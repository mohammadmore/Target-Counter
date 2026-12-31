<?php
if (!defined('GOAL_APP')) {
    http_response_code(404);
    exit;
}

// ---------------------------------------------------------------------------
// Teams, trend, reports
// ---------------------------------------------------------------------------
function feature_on($config, $name, $default = false)
{
    return is_array($config) && isset($config['features'][$name]) ? $config['features'][$name] === true : $default;
}

/** Ids of the teams defined in a goal's design. */
function team_ids($config)
{
    $ids = [];
    if (is_array($config) && isset($config['teams']) && is_array($config['teams'])) {
        foreach ($config['teams'] as $team) {
            if (is_array($team) && isset($team['id']) && is_string($team['id'])) {
                $ids[] = $team['id'];
            }
        }
    }
    return $ids;
}

/** Net score per team id. An undo is logged with its team, so it cancels out. */
function team_totals($conn, $slug)
{
    $stmt = $conn->prepare('SELECT team, SUM(new_score - old_score) AS total FROM score_log WHERE slug = ? AND team IS NOT NULL GROUP BY team');
    $stmt->bind_param('s', $slug);
    $stmt->execute();
    $result = $stmt->get_result();
    $totals = [];
    while ($r = $result->fetch_assoc()) {
        $totals[] = ['id' => $r['team'], 'score' => (int)$r['total']];
    }
    return $totals;
}

function utc_offset($config)
{
    try {
        $zone = new DateTimeZone(!empty($config['timezone']) ? $config['timezone'] : 'Asia/Tehran');
    } catch (Exception $e) {
        $zone = new DateTimeZone('Asia/Tehran');
    }
    return $zone->getOffset(new DateTime('now', $zone));
}

/** Score at the end of each day that had an update, oldest first. */
function score_trend($conn, $config, $slug)
{
    $offset = utc_offset($config);
    $stmt = $conn->prepare('SELECT d.day, l.new_score FROM (
            SELECT FLOOR((UNIX_TIMESTAMP(created_at) + ?) / 86400) AS day, MAX(id) AS id
            FROM score_log WHERE slug = ? GROUP BY day ORDER BY day DESC LIMIT ' . TREND_DAYS . '
        ) d JOIN score_log l ON l.id = d.id ORDER BY d.day');
    $stmt->bind_param('is', $offset, $slug);
    $stmt->execute();
    $result = $stmt->get_result();
    $days = [];
    while ($r = $result->fetch_assoc()) {
        $days[] = ['day' => gmdate('Y-m-d', (int)$r['day'] * 86400), 'score' => (int)$r['new_score']];
    }
    return $days;
}

function log_entry($r)
{
    return [
        'id' => (int)$r['id'],
        'kind' => $r['kind'],
        'oldScore' => (int)$r['old_score'],
        'newScore' => (int)$r['new_score'],
        'actor' => $r['actor'],
        'actorName' => $r['actor_name'],
        'team' => $r['team'],
        'note' => $r['note'],
        'reverted' => (bool)$r['reverted'],
        'at' => (int)$r['at'],
    ];
}

/** Newest first; $from/$to are local days (Y-m-d) or null. */
function score_entries($conn, $config, $slug, $limit, $from = null, $to = null)
{
    $offset = utc_offset($config);
    $start = $from ? strtotime($from . ' 00:00:00 UTC') - $offset : 0;
    $end = $to ? strtotime($to . ' 00:00:00 UTC') + 86400 - $offset : 2147483647;
    $stmt = $conn->prepare('SELECT id, kind, old_score, new_score, actor, actor_name, team, note, reverted, UNIX_TIMESTAMP(created_at) AS at
        FROM score_log WHERE slug = ? AND UNIX_TIMESTAMP(created_at) >= ? AND UNIX_TIMESTAMP(created_at) < ? ORDER BY id DESC LIMIT ?');
    $stmt->bind_param('siii', $slug, $start, $end, $limit);
    $stmt->execute();
    $result = $stmt->get_result();
    $entries = [];
    while ($r = $result->fetch_assoc()) {
        $entries[] = log_entry($r);
    }
    return $entries;
}

function read_day($data, $key)
{
    $value = isset($data[$key]) && is_string($data[$key]) ? $data[$key] : '';
    return preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $value, $m) && checkdate((int)$m[2], (int)$m[3], (int)$m[1]) ? $value : null;
}

// ---------------------------------------------------------------------------
// Client feedback on drafts
// ---------------------------------------------------------------------------
function list_feedback($conn, $slug)
{
    $stmt = $conn->prepare('SELECT id, revision, kind, author, body, resolved, UNIX_TIMESTAMP(created_at) AS at FROM feedback WHERE slug = ? ORDER BY id DESC LIMIT ' . FEEDBACK_LIMIT);
    $stmt->bind_param('s', $slug);
    $stmt->execute();
    $result = $stmt->get_result();
    $items = [];
    while ($r = $result->fetch_assoc()) {
        $items[] = [
            'id' => (int)$r['id'],
            'revision' => (int)$r['revision'],
            'kind' => $r['kind'],
            'author' => $r['author'],
            'body' => $r['body'],
            'resolved' => (bool)$r['resolved'],
            'at' => (int)$r['at'],
        ];
    }
    return $items;
}

/** The goal, if the request carries its draft link token or comes from someone with access to it. */
function feedback_goal($config, $conn, $data)
{
    $goal = resolve_goal($conn, read_slug(isset($data['goal']) ? $data['goal'] : null));
    $token = isset($data['draft']) && is_string($data['draft']) ? $data['draft'] : '';
    if ($goal && $token !== '' && !empty($goal['draft_token']) && hash_equals($goal['draft_token'], $token)) {
        return $goal;
    }
    if (!$goal) {
        fail(404, 'not_found');
    }
    require_goal_access($config, $conn, $goal);
    return $goal;
}
