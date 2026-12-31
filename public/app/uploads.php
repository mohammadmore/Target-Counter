<?php
if (!defined('GOAL_APP')) {
    http_response_code(404);
    exit;
}

// ---------------------------------------------------------------------------
// Uploads
// ---------------------------------------------------------------------------
function handle_upload()
{
    $kind = isset($_POST['kind']) ? $_POST['kind'] : '';
    if (!isset($_FILES['file']) || !is_array($_FILES['file']) || $_FILES['file']['error'] !== UPLOAD_ERR_OK) {
        fail(400, 'upload_failed');
    }
    $tmp = $_FILES['file']['tmp_name'];
    $size = (int)$_FILES['file']['size'];
    $head = (string)file_get_contents($tmp, false, null, 0, 16);

    if ($kind === 'image') {
        if ($size > 5 * 1024 * 1024) {
            fail(413, 'file_too_large');
        }
        $info = @getimagesize($tmp);
        $types = [IMAGETYPE_JPEG => 'jpg', IMAGETYPE_PNG => 'png', IMAGETYPE_WEBP => 'webp', IMAGETYPE_GIF => 'gif'];
        if (!$info || !isset($types[$info[2]])) {
            fail(415, 'unsupported_file');
        }
        $ext = $types[$info[2]];
    } elseif ($kind === 'font') {
        if ($size > 3 * 1024 * 1024) {
            fail(413, 'file_too_large');
        }
        $magic = substr($head, 0, 4);
        $fonts = ['wOF2' => 'woff2', 'wOFF' => 'woff', "\x00\x01\x00\x00" => 'ttf', 'true' => 'ttf', 'OTTO' => 'otf'];
        if (!isset($fonts[$magic])) {
            fail(415, 'unsupported_file');
        }
        $ext = $fonts[$magic];
    } else {
        fail(400, 'invalid_request');
    }

    $dir = dirname(__DIR__) . '/' . UPLOAD_DIR;
    if (!is_dir($dir) && !mkdir($dir, 0755, true)) {
        fail(500, 'server_error');
    }
    // Never let anything in the upload folder execute.
    if (!is_file($dir . '/.htaccess')) {
        file_put_contents($dir . '/.htaccess', implode("\n", [
            'Options -Indexes',
            'RemoveHandler .php .phtml .php3 .php4 .php5 .php7 .phps',
            'RemoveType .php .phtml .php3 .php4 .php5 .php7 .phps',
            '<FilesMatch "\\.(?i:php|phtml|phps|php[0-9])$">',
            '  <IfModule mod_authz_core.c>',
            '    Require all denied',
            '  </IfModule>',
            '</FilesMatch>',
            '<IfModule mod_headers.c>',
            '  Header set X-Content-Type-Options nosniff',
            '</IfModule>',
            '',
        ]));
    }
    $name = $kind . '-' . bin2hex(random_bytes(12)) . '.' . $ext;
    if (!move_uploaded_file($tmp, $dir . '/' . $name)) {
        fail(500, 'server_error');
    }
    @chmod($dir . '/' . $name, 0644);
    respond(200, ['url' => UPLOAD_DIR . '/' . $name]);
}
