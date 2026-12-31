<?php
if (!defined('GOAL_APP')) {
    http_response_code(404);
    exit;
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
function platform_marker($config)
{
    return !empty($config['admin_password_hash']) ? $config['admin_password_hash'] : hash('sha256', $config['admin_password']);
}

/** $scope is "platform", "user:<id>" or "goal:<slug>"; $marker ties the token to the current password. */
function sign_token($config, $scope, $exp, $marker)
{
    return hash_hmac('sha256', $scope . '|' . $exp . '|' . $marker, $config['token_secret']);
}

function issue_token($config, $scope, $marker, $ttl)
{
    $exp = time() + $ttl;
    $scopeB64 = rtrim(strtr(base64_encode($scope), '+/', '-_'), '=');
    return [$exp . '.' . $scopeB64 . '.' . sign_token($config, $scope, $exp, $marker), $exp];
}

/**
 * Who is making this request, or null:
 *   role   owner (password in kiyan-config.php) | admin | designer   — the studio
 *          manager | editor                                          — a client's people
 *          goal                                                      — shared password of one goal
 *   name, id, client (client id), slug (only for "goal"; stays valid after a rename)
 */
function read_token($config, $conn)
{
    $header = '';
    if (isset($_SERVER['HTTP_AUTHORIZATION'])) {
        $header = $_SERVER['HTTP_AUTHORIZATION'];
    } elseif (isset($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
        $header = $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
    } elseif (function_exists('apache_request_headers')) {
        foreach (apache_request_headers() as $name => $value) {
            if (strcasecmp($name, 'Authorization') === 0) {
                $header = $value;
            }
        }
    }
    if (!preg_match('/^Bearer\s+(\d+)\.([A-Za-z0-9_-]+)\.([a-f0-9]{64})$/', $header, $m)) {
        return null;
    }
    $exp = (int)$m[1];
    if ($exp < time()) {
        return null;
    }
    $scope = (string)base64_decode(strtr($m[2], '-_', '+/'));
    $valid = function ($marker) use ($config, $scope, $exp, $m) {
        return hash_equals(sign_token($config, $scope, $exp, $marker), $m[3]);
    };
    if ($scope === 'platform') {
        return $valid(platform_marker($config)) ? owner_auth() : null;
    }
    if (strpos($scope, 'user:') === 0) {
        $user = db_user($conn, (int)substr($scope, 5));
        return $user && !$user['disabled'] && !empty($user['password_hash']) && $valid($user['password_hash']) ? user_auth($user) : null;
    }
    if (strpos($scope, 'goal:') === 0) {
        $goal = resolve_goal($conn, substr($scope, 5));
        return $goal && !empty($goal['editor_password_hash']) && $valid($goal['editor_password_hash'])
            ? ['role' => 'goal', 'id' => null, 'name' => null, 'client' => null, 'slug' => $goal['slug']]
            : null;
    }
    return null;
}

function owner_auth()
{
    return ['role' => 'owner', 'id' => null, 'name' => 'مدیر اصلی', 'client' => null, 'slug' => null];
}

function user_auth($user)
{
    return [
        'role' => $user['role'],
        'id' => (int)$user['id'],
        'name' => $user['name'],
        'client' => $user['client_id'] === null ? null : (int)$user['client_id'],
        'slug' => null,
    ];
}

function is_studio($auth)
{
    return $auth && in_array($auth['role'], ['owner', 'admin', 'designer'], true);
}

function is_admin($auth)
{
    return $auth && in_array($auth['role'], ['owner', 'admin'], true);
}

function can_edit_score($auth, $goal)
{
    if (!$auth) {
        return false;
    }
    if (is_studio($auth) || ($auth['role'] === 'goal' && $auth['slug'] === $goal['slug'])) {
        return true;
    }
    return in_array($auth['role'], ['manager', 'editor'], true) && $auth['client'] !== null
        && $goal['client_id'] !== null && $auth['client'] === (int)$goal['client_id'];
}

/** Signed in as anyone (accounts and the owner, not a goal's shared password). */
function require_account($config, $conn)
{
    $auth = read_token($config, $conn);
    if (!$auth || $auth['role'] === 'goal') {
        fail(401, 'unauthorized');
    }
    return $auth;
}

function require_studio($config, $conn)
{
    $auth = require_account($config, $conn);
    if (!is_studio($auth)) {
        fail(403, 'forbidden');
    }
    return $auth;
}

function require_admin($config, $conn)
{
    $auth = require_account($config, $conn);
    if (!is_admin($auth)) {
        fail(403, 'forbidden');
    }
    return $auth;
}

function require_goal_access($config, $conn, $goal)
{
    $auth = read_token($config, $conn);
    if (!$auth) {
        fail(401, 'unauthorized');
    }
    if (!can_edit_score($auth, $goal)) {
        fail(403, 'forbidden');
    }
    return $auth;
}

function check_platform_password($config, $password)
{
    if (!is_string($password) || $password === '') {
        return false;
    }
    if (!empty($config['admin_password_hash'])) {
        return password_verify($password, $config['admin_password_hash']);
    }
    return hash_equals((string)$config['admin_password'], $password);
}

function throttle_file()
{
    $ip = isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : 'unknown';
    return sys_get_temp_dir() . '/kiyan_login_' . hash('sha256', $ip);
}

/** Reads and rewrites this IP's failure count under a lock, so parallel logins can't slip past it. */
function throttle_change($change)
{
    $handle = @fopen(throttle_file(), 'c+');
    if (!$handle || !flock($handle, LOCK_EX)) {
        error_log('goal api: login throttle unavailable');
        return $change(0)[1];
    }
    $data = json_decode((string)stream_get_contents($handle), true);
    $fresh = is_array($data) && isset($data['count'], $data['since']) && time() - (int)$data['since'] <= LOCKOUT_SECONDS;
    list($count, $result) = $change($fresh ? (int)$data['count'] : 0);
    rewind($handle);
    ftruncate($handle, 0);
    fwrite($handle, json_encode(['count' => $count, 'since' => $fresh && $count > 0 ? (int)$data['since'] : time()]));
    fclose($handle); // also releases the lock
    return $result;
}

/** Counts the attempt as failed BEFORE the password is checked. False = locked out. */
function throttle_reserve()
{
    return throttle_change(function ($count) {
        return $count >= MAX_FAILED_LOGINS ? [$count, false] : [$count + 1, true];
    });
}

/**
 * After a correct password: take back this attempt. Only the platform password
 * clears earlier failures — otherwise an editor could reset the count between
 * guesses at the platform password.
 */
function throttle_release($clearAll)
{
    throttle_change(function ($count) use ($clearAll) {
        return [$clearAll ? 0 : max(0, $count - 1), true];
    });
}
