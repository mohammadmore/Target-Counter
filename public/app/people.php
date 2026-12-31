<?php
if (!defined('GOAL_APP')) {
    http_response_code(404);
    exit;
}

// ---------------------------------------------------------------------------
// Clients and user accounts
// ---------------------------------------------------------------------------
function db_row($conn, $table, $id)
{
    $stmt = $conn->prepare('SELECT * FROM ' . $table . ' WHERE id = ?');
    $stmt->bind_param('i', $id);
    $stmt->execute();
    return $stmt->get_result()->fetch_assoc() ?: null;
}

function db_user($conn, $id)
{
    return db_row($conn, 'users', $id);
}

function db_user_by($conn, $column, $value)
{
    $stmt = $conn->prepare('SELECT * FROM users WHERE ' . $column . ' = ?');
    $stmt->bind_param('s', $value);
    $stmt->execute();
    return $stmt->get_result()->fetch_assoc() ?: null;
}

function list_clients($conn)
{
    $clients = [];
    $result = $conn->query('SELECT * FROM clients ORDER BY name');
    while ($c = $result->fetch_assoc()) {
        $clients[] = ['id' => (int)$c['id'], 'name' => $c['name'], 'brand' => decode_json($c['brand'])];
    }
    return $clients;
}

/** Creates a client, or changes only the fields that were sent. */
function save_client($conn, $data)
{
    $id = isset($data['id']) ? read_int($data['id'], 1, PHP_INT_MAX) : null;
    $existing = $id ? db_row($conn, 'clients', $id) : null;
    if ($id && !$existing) {
        fail(404, 'not_found');
    }
    $name = array_key_exists('name', $data) || !$existing ? text_field($data, 'name', 120) : $existing['name'];
    if ($name === '') {
        fail(400, 'name_required');
    }
    $brand = $existing ? $existing['brand'] : null;
    if (array_key_exists('brand', $data)) {
        $brand = is_array($data['brand']) ? json_encode($data['brand'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null;
        if ($brand === false || strlen((string)$brand) > MAX_CONFIG_BYTES) {
            fail(400, 'invalid_config');
        }
    }
    if ($existing) {
        $stmt = $conn->prepare('UPDATE clients SET name = ?, brand = ? WHERE id = ?');
        $stmt->bind_param('ssi', $name, $brand, $id);
        $stmt->execute();
    } else {
        $stmt = $conn->prepare('INSERT INTO clients (name, brand) VALUES (?, ?)');
        $stmt->bind_param('ss', $name, $brand);
        $stmt->execute();
        $id = $conn->insert_id;
    }
    return ['id' => (int)$id, 'name' => $name, 'brand' => decode_json($brand)];
}

function delete_client($conn, $id)
{
    foreach (['goals', 'users'] as $table) {
        $stmt = $conn->prepare('SELECT COUNT(*) FROM ' . $table . ' WHERE client_id = ?');
        $stmt->bind_param('i', $id);
        $stmt->execute();
        if ((int)$stmt->get_result()->fetch_row()[0] > 0) {
            fail(409, 'client_in_use');
        }
    }
    $stmt = $conn->prepare('DELETE FROM clients WHERE id = ?');
    $stmt->bind_param('i', $id);
    $stmt->execute();
}

/** Roles this person may create, change and remove. */
function manageable_roles($auth)
{
    if (is_admin($auth)) {
        return ['admin', 'designer', 'manager', 'editor'];
    }
    return $auth['role'] === 'designer' ? ['manager', 'editor'] : ($auth['role'] === 'manager' ? ['editor'] : []);
}

function can_manage_user($auth, $role, $clientId)
{
    return in_array($role, manageable_roles($auth), true)
        && ($auth['role'] !== 'manager' || ($clientId !== null && (int)$clientId === $auth['client']));
}

function public_user($u)
{
    return [
        'id' => (int)$u['id'],
        'name' => $u['name'],
        'username' => $u['username'],
        'role' => $u['role'],
        'clientId' => $u['client_id'] === null ? null : (int)$u['client_id'],
        'disabled' => (bool)$u['disabled'],
        'active' => !empty($u['password_hash']),
    ];
}

function list_users($conn, $auth)
{
    $users = [];
    $result = $conn->query('SELECT * FROM users ORDER BY name');
    while ($u = $result->fetch_assoc()) {
        if (can_manage_user($auth, $u['role'], $u['client_id'])) {
            $users[] = public_user($u);
        }
    }
    return $users;
}

/** The user, if this person may manage them. */
function managed_user($conn, $auth, $data)
{
    $id = read_int(isset($data['id']) ? $data['id'] : null, 1, PHP_INT_MAX);
    $user = $id ? db_user($conn, $id) : null;
    if (!$user || !can_manage_user($auth, $user['role'], $user['client_id'])) {
        fail(404, 'not_found');
    }
    if ((int)$user['id'] === $auth['id']) {
        fail(403, 'own_account'); // nobody locks themselves out
    }
    return $user;
}

function save_user($conn, $auth, $data)
{
    $existing = isset($data['id']) ? managed_user($conn, $auth, $data) : null;
    $name = text_field($data, 'name', 80);
    $username = strtolower(text_field($data, 'username', 40));
    $role = isset($data['role']) && is_string($data['role']) ? $data['role'] : '';
    $clientId = in_array($role, ['manager', 'editor'], true)
        ? ($auth['role'] === 'manager' ? $auth['client'] : read_int(isset($data['clientId']) ? $data['clientId'] : null, 1, PHP_INT_MAX))
        : null;
    if ($name === '') {
        fail(400, 'name_required');
    }
    if (!preg_match(USERNAME_PATTERN, $username)) {
        fail(400, 'invalid_username');
    }
    if (!can_manage_user($auth, $role, $clientId)) {
        fail(403, 'forbidden');
    }
    if (in_array($role, ['manager', 'editor'], true) && (!$clientId || !db_row($conn, 'clients', $clientId))) {
        fail(400, 'client_required');
    }
    $other = db_user_by($conn, 'username', $username);
    if ($other && (!$existing || $other['id'] !== $existing['id'])) {
        fail(409, 'username_taken');
    }
    $disabled = empty($data['disabled']) ? 0 : 1;
    if ($existing) {
        $id = (int)$existing['id'];
        $stmt = $conn->prepare('UPDATE users SET name = ?, username = ?, role = ?, client_id = ?, disabled = ? WHERE id = ?');
        $stmt->bind_param('sssiii', $name, $username, $role, $clientId, $disabled, $id);
        $stmt->execute();
        return ['user' => public_user(db_user($conn, $id)), 'invite' => null];
    }
    $stmt = $conn->prepare('INSERT INTO users (name, username, role, client_id) VALUES (?, ?, ?, ?)');
    $stmt->bind_param('sssi', $name, $username, $role, $clientId);
    $stmt->execute();
    $id = $conn->insert_id;
    $invite = create_invite($conn, $id);
    return ['user' => public_user(db_user($conn, $id)), 'invite' => $invite];
}

/** One-time link for choosing a password (new account or forgotten password). Only its hash is stored. */
function create_invite($conn, $id)
{
    $token = bin2hex(random_bytes(24));
    $hash = hash('sha256', $token);
    $expires = time() + INVITE_TTL;
    $stmt = $conn->prepare('UPDATE users SET invite_hash = ?, invite_expires = ? WHERE id = ?');
    $stmt->bind_param('sii', $hash, $expires, $id);
    $stmt->execute();
    return $token;
}

function invited_user($conn, $data)
{
    $token = isset($data['token']) && is_string($data['token']) ? $data['token'] : '';
    $user = preg_match('/^[a-f0-9]{48}$/D', $token) ? db_user_by($conn, 'invite_hash', hash('sha256', $token)) : null;
    if (!$user || $user['disabled'] || (int)$user['invite_expires'] < time()) {
        fail(404, 'invalid_invite');
    }
    return $user;
}

function set_user_password($conn, $id, $password)
{
    if (!is_string($password) || strlen($password) < 8) {
        fail(400, 'weak_password');
    }
    $hash = password_hash($password, PASSWORD_DEFAULT);
    $stmt = $conn->prepare('UPDATE users SET password_hash = ?, invite_hash = NULL, invite_expires = NULL WHERE id = ?');
    $stmt->bind_param('si', $hash, $id);
    $stmt->execute();
}

function login_result($config, $user, $ttl)
{
    list($token, $exp) = issue_token($config, 'user:' . $user['id'], $user['password_hash'], $ttl);
    return ['token' => $token, 'expiresAt' => $exp, 'scope' => 'platform'];
}
