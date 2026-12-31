<?php
/**
 * Serves index.html with this goal's own title, description and picture, so a
 * link sent in Telegram, WhatsApp, … shows the goal instead of a generic name.
 * On any problem the plain page is sent; the app itself handles the rest.
 */
define('GOAL_APP', 1);
foreach (['helpers', 'db', 'auth', 'people', 'reports'] as $part) {
    require __DIR__ . '/app/' . $part . '.php';
}
ini_set('display_errors', '0');
header('Content-Type: text/html; charset=UTF-8');
header('Cache-Control: no-cache');

/** 1234567 -> "1,234,567" in the page's digits. */
function local_number($n, $lang)
{
    $text = number_format($n);
    if ($lang === 'fa') {
        return strtr($text, ['0' => '۰', '1' => '۱', '2' => '۲', '3' => '۳', '4' => '۴', '5' => '۵', '6' => '۶', '7' => '۷', '8' => '۸', '9' => '۹', ',' => '٬']);
    }
    return $lang === 'ar'
        ? strtr($text, ['0' => '٠', '1' => '١', '2' => '٢', '3' => '٣', '4' => '٤', '5' => '٥', '6' => '٦', '7' => '٧', '8' => '٨', '9' => '٩', ',' => '٬'])
        : $text;
}

/** [title, description, picture, lang] for the link preview, or null. */
function share_info($row)
{
    $cfg = decode_json($row['config']);
    if (!is_array($cfg)) {
        return ['کیان‌تیم | تعهد سازمانی', 'سفیر مروارید کیان‌تیم', '', 'fa']; // the original single page has no stored design
    }
    $lang = isset($cfg['defaultLang']) && in_array($cfg['defaultLang'], ['fa', 'ar', 'en'], true) ? $cfg['defaultLang'] : 'fa';
    $asked = isset($_GET['lang']) ? $_GET['lang'] : '';
    if (is_string($asked) && isset($cfg['languages']) && is_array($cfg['languages']) && in_array($asked, $cfg['languages'], true)) {
        $lang = $asked;
    }
    $texts = isset($cfg['texts'][$lang]) && is_array($cfg['texts'][$lang]) ? $cfg['texts'][$lang] : [];
    $pick = function ($keys) use ($texts) {
        foreach ($keys as $k) {
            if (isset($texts[$k]) && is_string($texts[$k]) && trim($texts[$k]) !== '') {
                return $texts[$k];
            }
        }
        return '';
    };
    $score = (int)$row['score'];
    $target = max(1, (int)$row['target']);
    $vars = [
        '{target}' => local_number($target, $lang),
        '{score}' => local_number($score, $lang),
        '{remaining}' => local_number(max(0, $target - $score), $lang),
        '{percent}' => local_number((int)floor($score / $target * 100), $lang) . '%',
        '{unit}' => $pick(['unit']),
    ];
    $title = $pick(['pageTitle', 'title']);
    if ($title === '') {
        $title = isset($cfg['name']) && is_string($cfg['name']) ? $cfg['name'] : '';
    }
    $image = safe_asset(isset($cfg['shareImage']) ? $cfg['shareImage'] : '');
    return [strtr($title, $vars), strtr($pick(['subtitle', 'callToAction']), $vars), $image, $lang];
}

$html = (string)file_get_contents(__DIR__ . '/index.html');
try {
    $config = isset($_GET['studio']) || isset($_GET['preview']) || isset($_GET['invite']) ? null : load_config();
    if ($config) {
        $conn = db_connect($config);
        $row = resolve_goal($conn, isset($_GET['g']) && $_GET['g'] !== '' ? read_slug($_GET['g']) : get_setting($conn, 'default_goal'));
        if ($row && $row['published']) {
            list($title, $description, $image, $lang) = share_info($row);
            $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
                || (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https');
            $folder = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'])), '/');
            $base = ($https ? 'https://' : 'http://') . $_SERVER['HTTP_HOST'] . $folder . '/';
            $picture = $image === '' ? $base . 'share.png' : (strpos($image, 'https://') === 0 ? $image : $base . $image);
            $e = function ($s) {
                return htmlspecialchars($s, ENT_QUOTES, 'UTF-8');
            };
            $tags = '<title>' . $e($title) . '</title>'
                . '<meta name="description" content="' . $e($description) . '" />'
                . '<meta property="og:title" content="' . $e($title) . '" />'
                . '<meta property="og:description" content="' . $e($description) . '" />'
                . '<meta property="og:type" content="website" />'
                . '<meta property="og:url" content="' . $e($base . '?g=' . $row['slug']) . '" />'
                . '<meta property="og:image" content="' . $e($picture) . '" />'
                . '<meta property="og:image:width" content="1200" /><meta property="og:image:height" content="630" />'
                . '<meta name="twitter:card" content="summary_large_image" />';
            $start = strpos($html, '<!-- share:start -->');
            $end = strpos($html, '<!-- share:end -->');
            if ($title !== '' && $start !== false && $end !== false) {
                $html = substr($html, 0, $start) . $tags . substr($html, $end);
                $html = str_replace('<html lang="fa" dir="rtl">', '<html lang="' . $lang . '" dir="' . ($lang === 'en' ? 'ltr' : 'rtl') . '">', $html);
            }
        }
    }
} catch (Throwable $e) {
    error_log('goal page: ' . $e->getMessage());
}
echo $html;
