<?php
if (!defined('GOAL_APP')) {
    http_response_code(404);
    exit;
}

const MAX_VALUE = 999999999999999;   // 15 digits — safe for JS numbers
const DEFAULT_TARGET = 60000000;
const TOKEN_TTL = 43200;             // 12 hours
const REMEMBER_TTL = 2592000;        // 30 days
const MAX_FAILED_LOGINS = 8;
const LOCKOUT_SECONDS = 900;
const MAX_CONFIG_BYTES = 200000;
const MAX_NOTE_CHARS = 200;
const HISTORY_LIMIT = 30;
const SCHEMA_VERSION = 4;
const SLUG_PATTERN = '/^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/D';
const UPLOAD_DIR = 'uploads';
const REVISIONS_KEPT = 30;
const TREND_DAYS = 90;
const REPORT_LIMIT = 5000;
const FEEDBACK_LIMIT = 200;
const ACTIVITY_LIMIT = 300;
const INVITE_TTL = 604800;          // 7 days
const USERNAME_PATTERN = '/^[a-z0-9][a-z0-9._-]{2,39}$/D';
const CONTACT_TYPES = ['website', 'email', 'phone', 'whatsapp', 'telegram', 'instagram', 'linkedin', 'link'];
const MAX_CONTACTS = 12;

function respond($status, $body)
{
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function fail($status, $code, $extra = [])
{
    respond($status, ['error' => $code] + $extra);
}

/** Reads kiyan-config.php (one folder above the site, or next to api.php). Null = not installed. */
function load_config()
{
    $site = dirname(__DIR__);
    foreach ([dirname($site) . '/kiyan-config.php', $site . '/kiyan-config.php'] as $path) {
        if (is_file($path)) {
            $config = require $path;
            $ok = is_array($config) && !empty($config['db_user']) && !empty($config['db_name']) && !empty($config['token_secret'])
                && (!empty($config['admin_password_hash']) || !empty($config['admin_password']));
            return $ok ? $config : null;
        }
    }
    return null;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
function read_int($value, $min, $max)
{
    if (is_float($value) && floor($value) == $value) {
        $value = (string)(int)$value;
    }
    $int = filter_var($value, FILTER_VALIDATE_INT);
    if ($int === false || $int < $min || $int > $max) {
        return null;
    }
    return $int;
}

function read_slug($value)
{
    return is_string($value) && preg_match(SLUG_PATTERN, $value) ? $value : null;
}

function read_note($data)
{
    if (!isset($data['note']) || !is_string($data['note'])) {
        return null;
    }
    $note = trim($data['note']);
    if ($note === '') {
        return null;
    }
    return function_exists('mb_substr') ? mb_substr($note, 0, MAX_NOTE_CHARS) : substr($note, 0, MAX_NOTE_CHARS * 2);
}

function clip($value, $max)
{
    $value = trim((string)$value);
    return function_exists('mb_substr') ? mb_substr($value, 0, $max) : substr($value, 0, $max);
}

function safe_asset($value)
{
    $value = is_string($value) ? trim($value) : '';
    if ($value === '' || preg_match('#^uploads/[A-Za-z0-9._-]+$#', $value) || preg_match('#^https://[^\s"\'()<>\\\\]+$#', $value)) {
        return $value;
    }
    return '';
}

/** The studio's own branding shown in every page's credit (Asva logos + contact links). */
function platform_profile($conn)
{
    $raw = json_decode((string)get_setting($conn, 'platform_profile'), true);
    return sanitize_profile(is_array($raw) ? $raw : []);
}

function sanitize_profile($raw)
{
    $contacts = [];
    if (isset($raw['contacts']) && is_array($raw['contacts'])) {
        foreach ($raw['contacts'] as $c) {
            if (!is_array($c) || !isset($c['type'], $c['value']) || !in_array($c['type'], CONTACT_TYPES, true)) {
                continue;
            }
            $value = clip($c['value'], 200);
            if ($value === '') {
                continue;
            }
            $contacts[] = ['type' => $c['type'], 'value' => $value, 'label' => clip(isset($c['label']) ? $c['label'] : '', 60)];
            if (count($contacts) >= MAX_CONTACTS) {
                break;
            }
        }
    }
    return [
        'logoLight' => safe_asset(isset($raw['logoLight']) ? $raw['logoLight'] : ''),
        'logoDark' => safe_asset(isset($raw['logoDark']) ? $raw['logoDark'] : ''),
        'contacts' => $contacts,
    ];
}


function text_field($data, $key, $max)
{
    return isset($data[$key]) && is_string($data[$key]) ? clip($data[$key], $max) : '';
}
