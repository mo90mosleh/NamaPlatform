# اجرای بکاپ روی VPS با نقش موقت

این مسیر برای زمانی است که رمز اصلی postgres در اختیار مالک نیست. از Docker موجود VPS استفاده می‌شود، به Docker Desktop سرفیس یا دانلود image نیاز ندارد. اصل بکاپ‌ها در مسیر محافظت‌شده خارج Git می‌ماند. هیچ دستور راه‌اندازی سرویس تجاری اجرا نمی‌شود.

## دسترسی و امنیت

- رمز نقش موقت را در مدیریت رمز خود به صورت تصادفی با حداقل ۲۴ نویسه ASCII تولید کنید. برای هر پروژه رمز جدا.
- ابزار prepare-role.py فقط **پیشنهاد SQL** را در ترمینال خصوصی تولید می‌کند. رمز را با ورودی مخفی می‌گیرد و صرفاً SCRAM verifier را در SQL قرار می‌دهد؛ verifier هم محرمانه است. خروجی را به چت، Git، گزارش یا فایل غیرمحافظت‌شده نفرستید.
- نقش فقط با تأیید مالک در SQL Editor همان پروژه ایجاد شود. نقش pg_read_all_data و BYPASSRLS دارد تا بکاپ همه ردیف‌ها، حتی Auth، را پوشش دهد. اختیار ساخت نقش، دیتابیس، replication و superuser ندارد. default_transaction_read_only صرفاً پیش‌فرض قابل تغییر است، نه تضمین مطلق منع نوشتن. از این حساب فقط برای همین ابزار استفاده کنید.
- مدت ۴۵ دقیقه از زمان تولید پیشنهاد، محدودیت اعتبار **رمز** است و نشست فعال را خودکار قطع نمی‌کند. حتماً در پایان، حتی اگر backup شکست خورد، دستور cleanup پیشنهادی را در همان SQL Editor اجرا کنید. NOLOGIN، ابطال رمز و BYPASSRLS، REVOKE، خاتمه نشست‌ها و DROP ROLE را بررسی کنید. اگر قطع ارتباط رخ داد، اولویت با cleanup است. نقش را در Git یا report منتشر نکنید.
- pg_dumpall در این مسیر از --no-role-passwords استفاده می‌کند. فهرست نقش‌ها و مجوزها حفظ می‌شود، اما hash رمز نقش‌های PostgreSQL در roles.sql نیست؛ auth.users و سایر داده‌های احراز هویت کاربردی در database.dump با موفقیت بکاپ کامل دیتابیس پوشش داده می‌شوند. ساخت مجدد نقش‌های سرویس بخشی از مهاجرت است.
- بکاپ و inventory حاوی داده شخصی و احتمالا hash/توکن حساب‌های برنامه هستند. پوشه 0700 فقط دسترسی فایل را محدود می‌کند و رمزگذاری دیسک نیست. ابتدا مقصد محافظت‌شده و در صورت نیاز رمزگذاری‌شده را آماده کنید، سپس انتقال با SSH و نگهداری در محل رمزگذاری‌شده سرفیس. داده یا manifest کامل را منتشر نکنید.

## اجرا

در VPS با SSH و از مسیر ابزار:

    python3 --version
    docker image inspect postgres:17 --format '{{.Id}}'
    python3 prepare-role.py demo

در پنل Supabase پروژه Demo، SQL پیشنهادی را بررسی و اجرا کنید (فقط بخش setup). سپس از Connect، گزینه Session Pooler را انتخاب کنید و Host واقعی و پورت 5432 را بردارید. رمز همان رمز موقت است. نام کاربری pooler برابر نقش تولیدشده به اضافه نقطه و شناسه پروژه است.

    read -r -p 'Exact Session Pooler host: ' HOST
    read -r -p 'Temporary role name: ' ROLE
    ROOT="/var/backups/nama/migrations/$(date -u +%Y%m%dT%H%M%SZ)-demo"
    umask 077
    mkdir -p /var/backups/nama/migrations
    chmod 700 /var/backups/nama/migrations
    python3 toolkit.py backup --project demo --transport session --host "$HOST" --user "$ROLE.fntidoyddwhwncplocno" --temporary-role --verified-session-pooler --output "$ROOT"

اگر CA لازم است از گواهی رسمی همان پروژه استفاده کنید و --ca-file به فرمان اضافه کنید. بررسی TLS غیرفعال نشود. اگر عملیات شکست خورد ابتدا وضعیت manifest را بررسی کنید و SQL جمع‌آوری نقش را اجرا کنید. سپس خطای دقیق را برطرف کنید.

در پایان بکاپ، cleanup را در SQL Editor اجرا کنید و مطمئن شوید roles_remaining برابر صفر است. بعد اعتبارسنجی محلی:

    python3 toolkit.py verify --backup "$ROOT"
    python3 toolkit.py rehearse --backup "$ROOT" --output "${ROOT}-lab" --omit-unused-vault

omit-unused-vault فقط پس از بررسی خودکار وابستگی‌ها فعال می‌شود. بازیابی PostgreSQL عمومی ممکن است به علت سایر role/extension های Supabase شکست بخورد؛ در آن حالت اصل بکاپ را حفظ کنید و نتیجه rehearsal را ناقص ثبت کنید. مالکیت و ACLهای اصلی در تمرین فعلی replay نمی‌شوند. کانتینر موقت را پس از بررسی گزارش با فرمان cleanup ابزار بردارید.

    python3 toolkit.py cleanup --rehearsal "${ROOT}-lab"

بعد همان مراحل را برای rassan با prepare-role.py rassan و شناسه oozwypufxjkpamkdygjm و --project rassan تکرار کنید. خروجی staging راسان را فقط بعد از rehearsal موفق و پیش از cleanup بسازید:

    python3 toolkit.py derive-rassan --backup "$ROOT" --rehearsal "${ROOT}-lab" --output "${ROOT}-staging"

مقصد ROOT باید در هر اجرا جدید باشد. این مراحل یکپارچه‌سازی Auth و تبدیل داده به schema تجاری را انجام نمی‌دهند. بدون آزمون محصول و مهاجرت تأییدشده هیچ cutover مجاز نیست.

## وضعیت آزمون

تست‌های Python با fixture و mock در محیط توسعه اجرا شده‌اند. Docker/PG زنده، احراز هویت Session Pooler با نقش جدید، restore واقعی، CA و اتصال VPS در این تغییر تأیید نشده‌اند. نسخه‌های source در بررسی خواندنی 17.12 (Demo) و 17.11 (Rassan) بودند. هیچ نقش واقعی یا فایل بکاپ مشتری در این تغییر ایجاد نشده است.

## اصلاح بازیابی آرشیوهای ۱۸ دسامبر

بررسی فقط‌خواندنی کاتالوگ هر دو پروژه در ۱۹ دسامبر تأیید کرد که
`pg_toast.pg_toast_16608` و ایندکس آن اشیای داخلی فیزیکی متعلق به
`vault.secrets` هستند. نسخه قبلی این دو را به اشتباه وابستگی خارجی تشخیص می‌داد.
فقط همین جفت دقیق، برای شناسه‌های تأییدشدهٔ دمو و راسان و در صورت خالی بودن
جدول و تعلق آن به افزونه، در بررسی سازگاری پذیرفته می‌شود. هیچ وابستگی
دیگر یا مرجع متنی Vault نادیده گرفته نمی‌شود. آرشیو اصلی و checksum بدون
تغییر می‌مانند. محیط آزمایشی فقط نام نقش‌های مورد نیاز سیاست‌های RLS را
با NOLOGIN و بدون امتیاز یا رمز می‌سازد. اگر pg_restore خطا دهد،
جزئیات در restore-stderr.private.txt داخل پوشه خصوصی گزارش باقی می‌ماند؛
محتوای کامل آن را عمومی نکنید. ۱۲ آزمون واحد موفق، بازیابی واقعی در انتظار اجرای VPS.
