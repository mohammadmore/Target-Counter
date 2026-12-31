<?php
/**
 * One-time browser installer for cPanel hosts (no code editing needed).
 *
 * Asks for the MySQL details and an admin password, tests them, writes
 * kiyan-config.php, merges the shipped rules into .htaccess and then deletes
 * itself. Once a config exists (an update), it only refreshes the rules and
 * deletes itself; it never touches the config or the database then. Only a database on this
 * server is accepted, so a stranger who finds the page before the owner does
 * cannot connect the site to a database of their own.
 *
 * Syntax is kept old on purpose: it must still run on outdated PHP versions to
 * be able to say which version is needed.
 */
@ini_set('display_errors', '0');
header('Content-Type: text/html; charset=UTF-8');
header('Cache-Control: no-store');
header('X-Frame-Options: DENY');
header('X-Robots-Tag: noindex');

define('MIN_PASSWORD', 10);
$parentConfig = dirname(__DIR__) . '/kiyan-config.php';
$localConfig = __DIR__ . '/kiyan-config.php';

function h($s)
{
    return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
}

function field($name)
{
    return isset($_POST[$name]) && is_string($_POST[$name]) ? $_POST[$name] : '';
}

/** [label, passed, how to fix] for everything the app needs from the host. */
function requirements()
{
    return array(
        array('نسخه‌ی PHP (الان ' . PHP_VERSION . ')', PHP_VERSION_ID >= 70400, 'در cPanel وارد MultiPHP Manager (یا Select PHP Version) شوید و نسخه‌ی 8.1 یا بالاتر را برای این سایت انتخاب کنید.'),
        array('اتصال به MySQL', class_exists('mysqli') && method_exists('mysqli_stmt', 'get_result'), 'در cPanel وارد Select PHP Version و بخش Extensions شوید و nd_mysqli (یا mysqli و mysqlnd) را روشن کنید.'),
        array('اجازه‌ی نوشتن در پوشه‌ی سایت', is_writable(__DIR__), 'از پشتیبانی هاست بخواهید دسترسی پوشه‌ی سایت را روی 755 و مالک آن را کاربر شما بگذارد.'),
        array('کامل بودن فایل‌ها', is_file(__DIR__ . '/api.php') && is_file(__DIR__ . '/index.html') && is_file(__DIR__ . '/app/db.php') && is_dir(__DIR__ . '/assets'), 'فایل ZIP را دوباره در همین پوشه Extract کنید.'),
    );
}

/** Connects and proves the user may create, change and drop tables. Returns the error text or ''. */
function test_database($name, $user, $pass, &$legacyScore)
{
    mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);
    try {
        $db = new mysqli('localhost', $user, $pass, $name);
    } catch (Exception $e) {
        $code = $e->getCode();
        if ($code === 1045 || $code === 1698) {
            return 'نام کاربری یا رمز دیتابیس درست نیست. نام کاربری را کامل و همراه پیشوند وارد کنید (مثل myhost_user).';
        }
        if ($code === 1044 || $code === 1049) {
            return 'این کاربر به دیتابیس دسترسی ندارد، یا نام دیتابیس اشتباه است. در cPanel، بخش MySQL Databases، کاربر را با Add User To Database به دیتابیس وصل کنید و ALL PRIVILEGES را بزنید.';
        }
        return 'اتصال به دیتابیس برقرار نشد (کد ' . (int)$code . '). این کد را برای پشتیبانی هاست بفرستید.';
    }
    try {
        $db->query('DROP TABLE IF EXISTS kiyan_install_test');
        $db->query('CREATE TABLE kiyan_install_test (id INT NOT NULL)');
        $db->query('ALTER TABLE kiyan_install_test ADD COLUMN v INT NULL');
        $db->query('DROP TABLE kiyan_install_test');
    } catch (Exception $e) {
        return 'کاربر دیتابیس اجازه‌ی کافی ندارد. در cPanel، بخش MySQL Databases، برای این کاربر ALL PRIVILEGES را بزنید.';
    }
    try {
        $row = $db->query('SELECT score FROM kiyan_score WHERE id = 1')->fetch_row();
        $legacyScore = $row ? (int)$row[0] : null;
    } catch (Exception $e) {
        $legacyScore = null; // no earlier version in this database
    }
    return '';
}

/** Creates the file only if it doesn't exist yet. */
function write_config($path, $values)
{
    $handle = @fopen($path, 'x');
    if (!$handle) {
        return false;
    }
    @chmod($path, 0600);
    $code = "<?php\n// Written by install.php. Keep this file private.\nreturn " . var_export($values, true) . ";\n";
    $ok = fwrite($handle, $code) === strlen($code);
    fclose($handle);
    if (!$ok) {
        @unlink($path);
    }
    return $ok;
}

/** Adds our rules to .htaccess and keeps what the host put there (e.g. the PHP version). */
function merge_htaccess()
{
    $source = __DIR__ . '/htaccess.txt';
    $target = __DIR__ . '/.htaccess';
    if (!is_file($source)) {
        return is_file($target); // manual upload: .htaccess came with the files
    }
    $current = is_file($target) ? (string)file_get_contents($target) : '';
    $block = "# BEGIN goal-platform\n" . trim((string)file_get_contents($source)) . "\n# END goal-platform\n";
    $start = strpos($current, '# BEGIN goal-platform');
    $end = strpos($current, "# END goal-platform");
    if ($start !== false && $end !== false && $end > $start) {
        $after = ltrim(substr($current, $end + strlen('# END goal-platform')), "\r\n");
        $next = substr($current, 0, $start) . $block . ($after === '' ? '' : "\n" . $after);
    } elseif (strpos($current, 'kiyan-config') !== false) {
        $next = $current; // uploaded or edited by hand: leave it alone
        if (strpos($current, 'index.php') === false) {
            $next = "DirectoryIndex index.php index.html\n" . $current;
        }
    } else {
        $next = ($current === '' ? '' : rtrim($current) . "\n\n") . $block;
    }
    if ($next !== $current && @file_put_contents($target, $next, LOCK_EX) === false) {
        return false;
    }
    @unlink($source);
    return true;
}

$installed = @is_file($parentConfig) || is_file($localConfig);
$checks = requirements();
$ready = true;
foreach ($checks as $c) {
    $ready = $ready && $c[1];
}
$error = '';
$done = false;
$removed = false;
$htaccessOk = true;
$legacyScore = null;

if (!$installed && $ready && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $name = trim(field('db_name'));
    $user = trim(field('db_user'));
    $admin = field('admin_password');
    if ($name === '' || $user === '' || field('db_pass') === '') {
        $error = 'هر سه مورد دیتابیس را پر کنید.';
    } elseif (strlen($admin) < MIN_PASSWORD) {
        $error = 'رمز مدیر باید حداقل ۱۰ کاراکتر باشد.';
    } elseif ($admin !== field('admin_password2')) {
        $error = 'رمز مدیر و تکرار آن یکی نیستند.';
    } elseif ($admin === field('db_pass')) {
        $error = 'رمز مدیر نباید همان رمز دیتابیس باشد.';
    } else {
        $error = test_database($name, $user, field('db_pass'), $legacyScore);
        if ($error !== '') {
            sleep(1); // slows down guessing
        } else {
            $values = array(
                'db_host' => 'localhost',
                'db_user' => $user,
                'db_pass' => field('db_pass'),
                'db_name' => $name,
                'admin_password_hash' => password_hash($admin, PASSWORD_DEFAULT),
                'admin_password' => '',
                'token_secret' => bin2hex(random_bytes(32)),
                'allowed_origins' => array(),
            );
            // Rules first: they protect the config if it has to live next to the site.
            $htaccessOk = merge_htaccess();
            if (write_config($parentConfig, $values) || write_config($localConfig, $values)) {
                $done = true;
                $removed = @unlink(__FILE__);
            } else {
                $error = 'فایل تنظیمات ذخیره نشد. از پشتیبانی هاست بخواهید اجازه‌ی نوشتن در پوشه‌ی سایت را فعال کند.';
            }
        }
    }
}
if ($installed && $ready) {
    $htaccessOk = merge_htaccess();
    $removed = $htaccessOk && @unlink(__FILE__);
}
$https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
    || (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https');
?>
<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>نصب صفحه‌های هدف</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#f3f0ff;color:#1e1b3a;font:16px/1.8 Tahoma,Vazirmatn,sans-serif}
main{max-width:560px;margin:0 auto;padding:32px 16px 64px}
h1{font-size:26px;line-height:1.4;margin:0 0 4px}h2{font-size:18px;margin:0 0 8px}
section{background:#fff;border-radius:16px;padding:20px;margin-top:16px}
p{margin:0 0 8px}ul{list-style:none;margin:0;padding:0}li{padding:6px 0}
.ok::before{content:"✓ ";color:#047857;font-weight:bold}.no::before{content:"✗ ";color:#b91c1c;font-weight:bold}
.fix{display:block;color:#7f1d1d;font-size:14px}
label{display:block;margin-top:14px;font-weight:bold}small{display:block;font-weight:normal;color:#565073;font-size:13px}
input{width:100%;min-height:46px;margin-top:4px;padding:8px 12px;border:1px solid #8b84ad;border-radius:10px;font:16px Consolas,monospace;direction:ltr;text-align:left}
input:focus,button:focus,a:focus{outline:3px solid #a78bfa;outline-offset:2px}
button,.go{display:block;width:100%;margin-top:20px;padding:13px;border:0;border-radius:12px;background:#5b21b6;color:#fff;font:bold 16px Tahoma,sans-serif;text-align:center;text-decoration:none;cursor:pointer}
.err,.warn{border-radius:12px;padding:12px 16px;margin-top:16px}.err{background:#fee2e2;color:#7f1d1d}.warn{background:#fef3c7;color:#713f12}
</style>
</head>
<body>
<main>
<h1>نصب صفحه‌های هدف</h1>
<?php if ($done) { ?>
<section>
<h2 class="ok">نصب تمام شد</h2>
<?php if ($legacyScore !== null) { ?>
<p>امتیاز قبلی پیدا شد: <b><?php echo h(number_format($legacyScore)); ?></b>. صفحه‌ی کیان با همین امتیاز منتقل می‌شود.</p>
<?php } else { ?>
<p>در این دیتابیس امتیازی از نسخه‌ی اول پیدا نشد. اگر سایت خالی بود، صفحه‌ی اول را از استودیو بسازید.</p>
<?php } ?>
<a class="go" href="./?studio">ورود به استودیو</a>
<a class="go" href="./">دیدن سایت</a>
</section>
<?php if (!$removed) { ?><p class="warn">فایل install.php خودکار پاک نشد. آن را در File Manager پاک کنید.</p><?php } ?>
<?php if (!$htaccessOk) { ?><p class="warn">قوانین امنیتی اضافه نشد. در File Manager نام فایل htaccess.txt را به <bdi>.htaccess</bdi> تغییر دهید.</p><?php } ?>
<?php } elseif ($installed) { ?>
<section>
<h2>سایت قبلاً نصب شده است</h2>
<?php if ($removed) { ?>
<p>نسخه‌ی تازه آماده است. صفحه‌ها، امتیازها و رمزها دست‌نخورده ماندند.</p>
<?php } ?>
<a class="go" href="./">دیدن سایت</a>
</section>
<?php foreach ($checks as $c) { if (!$c[1]) { ?><p class="err"><?php echo h($c[0] . ': ' . $c[2]); ?></p><?php } } ?>
<?php if (!$htaccessOk) { ?><p class="warn">قوانین تازه اضافه نشد. اجازه‌ی نوشتن روی فایل <bdi>.htaccess</bdi> را بررسی و این صفحه را تازه کنید.</p><?php } elseif ($ready && !$removed) { ?><p class="warn">فایل install.php خودکار پاک نشد. آن را در File Manager پاک کنید.</p><?php } ?>
<?php } else { ?>
<p>این فرم را یک بار پر کنید. بقیه‌ی کارها خودکار انجام می‌شود.</p>
<?php if ($error !== '') { ?><p class="err" role="alert"><?php echo h($error); ?></p><?php } ?>
<?php if (!$https) { ?><p class="warn">آدرس این صفحه با https شروع نمی‌شود. اگر سایت SSL دارد، اول همین صفحه را با https باز کنید تا رمزها امن فرستاده شوند.</p><?php } ?>
<section>
<h2>بررسی هاست</h2>
<ul>
<?php foreach ($checks as $c) { ?>
<li class="<?php echo $c[1] ? 'ok' : 'no'; ?>"><?php echo h($c[0]); ?><?php if (!$c[1]) { ?><span class="fix"><?php echo h($c[2]); ?></span><?php } ?></li>
<?php } ?>
</ul>
</section>
<?php if ($ready) { ?>
<form method="post" autocomplete="off">
<section>
<h2>دیتابیس</h2>
<label>نام دیتابیس<small>از بخش MySQL Databases در cPanel، همراه پیشوند</small>
<input name="db_name" required value="<?php echo h(field('db_name')); ?>"></label>
<label>نام کاربری دیتابیس<small>همراه پیشوند</small>
<input name="db_user" required value="<?php echo h(field('db_user')); ?>"></label>
<label>رمز کاربر دیتابیس
<input name="db_pass" type="password" required autocomplete="off"></label>
</section>
<section>
<h2>رمز مدیر سایت</h2>
<p>با این رمز وارد استودیو می‌شوید. رمز تازه‌ای بسازید و آن را جای امنی نگه دارید.</p>
<label>رمز مدیر<small>حداقل ۱۰ کاراکتر</small>
<input name="admin_password" type="password" required minlength="10" autocomplete="new-password"></label>
<label>تکرار رمز مدیر
<input name="admin_password2" type="password" required minlength="10" autocomplete="new-password"></label>
<button>بررسی و نصب</button>
</section>
</form>
<?php } else { ?>
<a class="go" href="install.php">بررسی دوباره</a>
<?php } } ?>
</main>
</body>
</html>
