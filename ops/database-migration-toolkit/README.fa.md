# راهنمای اپراتور — پشتیبان و آماده‌سازی مهاجرت

**اگر رمز اصلی PostgreSQL در دسترس نیست یا Docker روی Surface نصب نشده است:** مسیر [VPS و نقش موقت](VPS-RECOVERY.fa.md) را اجرا کنید. ابزار از image کش‌شده استفاده می‌کند و اجازه دانلود خودکار ندارد. ساخت و لغو نقش موقت در پنل مبدأ توسط مالک و جدا از فرمان read-only backup انجام می‌شود.

این ابزار نسخهٔ محصول را تغییر نمی‌دهد. اتصال به مبدأ فقط خواندنی است. هیچ مقصد شبکه‌ای برای restore ندارد؛ بازیابی فقط در کانتینر موقت PostgreSQL 17 بدون پورت منتشرشده انجام می‌شود. هیچ role ساخته یا رمز حسابی تغییر داده نمی‌شود. `roles.sql` صرفاً برای نگهداری است و اجرا نمی‌شود.

**در این تحویل پشتیبان واقعی Demo یا Rassan تهیه نشده است.** دسترسی Supabase MCP در محیط موجود نبود. خروجی آزمایش دادهٔ ساختگی است. قبل از مهاجرت، مراحل زیر باید روی دستگاه مالک اجرا و خروجی واقعی بررسی شود.

## پیش‌نیاز Surface و امنیت

- Windows PowerShell **5.1** در کنسول عادی، Python 3.9+ و Docker Desktop با Linux containers. ISE و transcript مناسب ورود رمز نیستند.
- برای `--engine native` ابزارهای `psql`, `pg_dump`, `pg_dumpall`, `pg_restore` نسخهٔ **17** در PATH لازم‌اند. برای rehearsal همچنان Docker لازم است.
- فضای کافی برای آرشیو، پایگاه بازیابی و فایل‌های استخراجی؛ خروجی خارج Git و روی دیسک رمزگذاری‌شده با BitLocker باشد. پوشهٔ خروجی جدید باید وجود نداشته باشد.
- `database.dump`، `roles.sql` و `schema.sql` محرمانه‌اند؛ ممکن است hash رمز، اطلاعات اشخاص یا متن توابع حساس داشته باشند. در Git، پیام‌رسان، گزارش CI یا فضای عمومی بارگذاری نشوند. SHA-256 رمزگذاری نیست؛ یک نسخهٔ رمزگذاری‌شده و یک checksum مستقل آفلاین نگه دارید.
- رمز پایگاه فقط در prompt مخفی وارد می‌شود. ابزار فایل pgpass موقت با ACL محدود می‌سازد و پس از پایان حذف می‌کند. رمز در arguments یا log قرار نمی‌گیرد. در قطع برق/kill اجباری پوشه‌های موقت `nama-db-*` را بررسی و حذف کنید. حافظهٔ Python پاک‌سازی رمزنگاری‌شده را تضمین نمی‌کند.
- پشتیبان باید با حساب موجود دارای خواندن همهٔ شِماها، Auth، ledger و global roles گرفته شود. اگر `pg_dumpall --roles-only` یا خواندن جدول رد شد، عملیات ناقص است؛ ابزار مجوزی ایجاد نمی‌کند و این شکست را نادیده نمی‌گیرد.

## اجرای Windows — اتصال مستقیم

در پوشهٔ استخراج‌شدهٔ toolkit (کنار Run.ps1) اجرا کنید. رمز در متن فرمان نیست:

```powershell
py -3 --version
docker version
docker pull postgres:17
$root = Join-Path $env:USERPROFILE ('NamaMigration-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $root | Out-Null
$demo = Join-Path $root 'demo-original'
$rassan = Join-Path $root 'rassan-original'
.\Run.ps1 -ToolkitArguments @('backup','--project','demo','--transport','direct','--host','db.fntidoyddwhwncplocno.supabase.co','--user','postgres','--output',$demo)
if ($LASTEXITCODE -ne 0) { throw 'Demo backup incomplete' }
.\Run.ps1 -ToolkitArguments @('backup','--project','rassan','--transport','direct','--host','db.oozwypufxjkpamkdygjm.supabase.co','--user','postgres','--output',$rassan)
if ($LASTEXITCODE -ne 0) { throw 'Rassan backup incomplete' }
```

در صورت محدودیت اجرای اسکریپت سازمانی، policy دائمی را تغییر ندهید؛ همان آرگومان‌ها را با `py -3 .\toolkit.py` اجرا کنید. اتصال مستقیم ممکن است نیازمند IPv6 باشد. TLS با `verify-full` اجباری است. برای زنجیرهٔ CA خصوصی/ارائه‌شده توسط Supabase، `--ca-file` و مسیر فایل معتبر را اضافه کنید؛ TLS را خاموش نکنید.

### Session Pooler تأییدشده

در Dashboard رسمی **همان پروژه** بخش Connect → Session pooler را باز کنید. hostname دقیق را کپی کنید، نام کاربر پروژه‌دار و پورت 5432 را بررسی کنید. Transaction pooler با پورت 6543 پشتیبانی نمی‌شود. ابزار snapshot مشترک را عملی آزمایش می‌کند اما از روی hostname نمی‌تواند تنظیم داخلی pooler را اثبات کند؛ فلگ زیر تأیید اپراتور است، نه کشف خودکار.

```powershell
$poolerHost = Read-Host 'Exact Session Pooler hostname from Supabase Connect'
.\Run.ps1 -ToolkitArguments @('backup','--project','rassan','--transport','session','--verified-session-pooler','--host',$poolerHost,'--port','5432','--user','postgres.oozwypufxjkpamkdygjm','--output',$rassan)
```

برای Demo، project=`demo`، user=`postgres.fntidoyddwhwncplocno`، hostname همان پروژه و output=`$demo` است. برای تلاش مجدد پوشهٔ **جدید** انتخاب کنید؛ پوشهٔ ناقص را بازنویسی نکنید. اگر نشست پایدار و export/import snapshot کار نکند عملیات شکست می‌خورد؛ به transaction pooler برنگردید.

## بررسی، بازیابی آزمایشی و خروجی مهاجرت

```powershell
.\Run.ps1 -ToolkitArguments @('verify','--backup',$demo)
.\Run.ps1 -ToolkitArguments @('verify','--backup',$rassan)
$demoLab = Join-Path $root 'demo-rehearsal'
$rassanLab = Join-Path $root 'rassan-rehearsal'
.\Run.ps1 -ToolkitArguments @('rehearse','--backup',$demo,'--output',$demoLab,'--omit-unused-vault')
if ($LASTEXITCODE -ne 0) { throw 'Demo restore failed: inspect private manifest' }
.\Run.ps1 -ToolkitArguments @('rehearse','--backup',$rassan,'--output',$rassanLab,'--omit-unused-vault')
if ($LASTEXITCODE -ne 0) { throw 'Rassan restore failed: inspect private manifest' }
$migration = Join-Path $root 'rassan-tenant-staging'
.\Run.ps1 -ToolkitArguments @('derive-rassan','--backup',$rassan,'--rehearsal',$rassanLab,'--output',$migration)
```

`--omit-unused-vault` فقط در فهرست **مشتق** restore، extension و comment/schema مرتبط را کنار می‌گذارد، مشروط به خالی بودن Vault و نبود وابستگی شناسایی‌شده. آرشیو اصلی و SQL اصلی تغییر نمی‌کنند. وابستگی دینامیک خارج DB را اپراتور نیز باید بررسی کند. اگر extension یا role دیگر موجود نباشد restore متوقف می‌شود؛ ابزار role ایجاد نمی‌کند. لازم است محیط آزمایشِ مورد تأیید از قبل وابستگی‌ها را داشته باشد یا نگاشت شِما به‌صورت جداگانه بررسی شود. موفقیت fixture به معنی سازگاری خودکار همهٔ افزونه‌های Supabase نیست.

`reconciliation.json` تعداد و fingerprint تمام ردیف‌ها، تعریف policy و RLS را مقایسه می‌کند. original owners/grants حفظ شده‌اند اما در rehearsal با `--no-owner --no-privileges` اجرا نمی‌شوند. این آزمون، احراز هویت GoTrue یا اعمال واقعی مجوزها با roleهای هدف را تأیید نمی‌کند. اندازهٔ جدول‌های بسیار بزرگ ممکن است نیازمند fingerprint دسته‌ای در نسخهٔ بعد باشد.

خروجی `derive-rassan` فقط staging JSON برای جدول‌های public دارای organization_id تأییدشده و سازمان مقصد است. سازمان مصنوعی حذف از **این خروجی** می‌شود؛ هیچ ردیفی در مبدأ یا پشتیبان اصلی حذف نمی‌شود. جدول ناشناخته/tenant column جدید یا شناسهٔ ممنوع در دادهٔ منتخب باعث توقف می‌شود. Auth، جدول‌های بدون tenant مستقیم و snapshotهای JSON نیازمند نگاشت تجاری‌اند؛ به همین دلیل `migration-manifest.json` عمداً `complete=false` دارد. این خروجی importer آمادهٔ production نیست و نباید با پشتیبان بازیابی کامل اشتباه گرفته شود.

پس از بررسی گزارش‌ها، کانتینرهای محلی را حذف کنید؛ فایل‌های پشتیبان باقی می‌مانند:

```powershell
.\Run.ps1 -ToolkitArguments @('cleanup','--rehearsal',$demoLab)
.\Run.ps1 -ToolkitArguments @('cleanup','--rehearsal',$rassanLab)
```

## Ubuntu — همان قرارداد

این فرمان‌ها برای دستگاه آزمایش جداگانه هستند، نه VPS عملیاتی EforU/NamaConsole:

```bash
mkdir -m 700 "$HOME/nama-migration-private"
./run.sh backup --project demo --transport direct --host db.fntidoyddwhwncplocno.supabase.co --user postgres --output "$HOME/nama-migration-private/demo-original"
./run.sh verify --backup "$HOME/nama-migration-private/demo-original"
./run.sh rehearse --backup "$HOME/nama-migration-private/demo-original" --output "$HOME/nama-migration-private/demo-lab" --omit-unused-vault
./run.sh cleanup --rehearsal "$HOME/nama-migration-private/demo-lab"
```

## تکمیل بازیابی محیط، جدا از SQL

قبل از اعلام پشتیبان کامل محیط، در پوشهٔ امن خارج Git یک checklist با زمان، مسئول و نتیجه تهیه کنید. `environment_complete` خودکار true نمی‌شود:

1. تنظیمات Auth شامل site URL، redirect allowlist، providerها، policy رمز، SMTP و rate limits را از پنل رسمی ثبت کنید. منبع Edge Functionها، نسخه، import map، verify_jwt، نام متغیرها و تنظیمات gateway را حفظ کنید.
2. مقادیر کلید JWT، service role و AES-GCM/SMTP صرفاً در مخزن اسرار مستقل و رمزگذاری‌شده نگهداری شوند؛ نه در گزارش، سورس یا دستور. secretهای غیرقابل‌خواندن پنل باید از مرجع امن مالک بازیابی شوند. ابزار آنها را دانلود نمی‌کند.
3. Storage: inventory تعداد metadata objects را نشان می‌دهد. اگر غیرصفر شد، فایل‌های واقعی باید با سازوکار مجاز Storage جداگانه دانلود و checksum شوند؛ SQL فقط metadata را حفظ می‌کند. ادعای قبلی صفر بودن باید با خروجی جدید تأیید شود. پیوند اسناد خارجی نیز محتوای فایل مقصد نیست.
4. داده‌های browser-only را از قابلیت export واقعی برنامه برای هر حساب/سازمان جمع کنید. تمام localStorage را dump نکنید؛ session/access/refresh token نباید وارد بستهٔ انتقال شوند. راهنمای compatibility فهرست منابع را دارد.
5. حین capture تغییر شِما و تنظیمات را متوقف نگه دارید؛ pg_dump و شمارش‌ها snapshot یکسان دارند اما global roles/config بیرون همان snapshot مشاهده می‌شوند. نسخهٔ اصلی را پس از verify دیگر ویرایش نکنید.
6. بازیابی اضطراری کامل در محیط **جدید و خالی با نسخه‌ها/افزونه‌ها/roleهای موجود سازگار** نیازمند اجرای بازبینی‌شدهٔ ownership/ACL و تنظیمات Auth/Edge/Storage است. replay خودکار roles.sql یا restore روی استقرار موجود مجاز نیست. toolkit عمداً چنین فرمانی ارائه نمی‌کند.

برای اتصال مدارک آمادهٔ غیرتوکنی در زمان capture می‌توان `--attachments` را به پوشهٔ امن اشاره داد. ابزار تمام فایل‌های آن را کپی می‌کند؛ پیش از استفاده محتوا را بازبینی کنید. هیچ کلید خصوصی یا credential به PR/بستهٔ تحویل اضافه نشود.

## آزمون‌های قابل تکرار

```bash
python3 -m unittest discover -s tests -q
python3 tests/integration.py
```

آزمون دوم Docker محلی لازم دارد و فقط fixture ساختگی می‌سازد؛ کانتینرهای خودش را در پایان حذف می‌کند. اجرای واقعی Windows، شبکهٔ Supabase، Session Pooler و ورود GoTrue باید جداگانه ثبت شوند.


### تفکیک سازمان راسان — دامنهٔ بررسی‌شده

جدول `public.process_training_videos` نیز در خروجی منتخب لحاظ می‌شود. جدول‌های `public.users` (حاوی هش رمز)، `public.sessions` (هش نشست)، `portal_auth.owner_emails` و سه جدول `rassan_import.batches/changes/registry` صریحاً در دامنهٔ تعویق قرار دارند. فایل manifest شمار رکوردهای سازمان منتخب و علت تعویق را ثبت می‌کند؛ محتوای آن‌ها به staging عملیاتی کپی نمی‌شود و در پشتیبان اصلی باقی می‌ماند. نگاشت هویت‌ها و مجوزها، و بررسی تاریخچهٔ واردسازی و جدول غیرمستقیم runs جداگانه لازم است. نشست‌های قدیمی نباید مهاجرت داده شوند. هر ستون حوزهٔ سازمانی خارج از فهرست دقیق، همچنان اجرا را متوقف می‌کند. برای اجرای مجدد فقط derive-rassan را با همان گزارش بازیابی معتبر و پوشهٔ خروجی جدید اجرا کنید.
