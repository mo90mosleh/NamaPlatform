# راهنمای نصب نسخهٔ تجاری نما برای EforU

این راهنما برای مالک محصول و مدیر سرور است. نصب را ابتدا با دادهٔ آزمایشی روی سرور مرحلهٔ پذیرش انجام دهید. مجوز و محدودیت‌های دسترسی نسخهٔ فعلی در [گزارش E1](../../docs/NAMA_EFORU_E1_RELEASE_CANDIDATE.md#authorization-and-readiness) آمده است. برای نصب نیازی به تغییر کد برنامه نیست.

## اطلاعات مورد نیاز از مالک محصول

- نام دامنهٔ اختصاصی و دسترسی مدیر DNS. مدیر سرور باید دسترسی اینترنتی به پورت‌های ۸۰ و ۴۴۳ را برقرار کند.
- نام نمایشی سازمان و شناسهٔ نصب. شناسهٔ سازمان را با فرمان زیر ایجاد کنید و مقدار آن را برای بازیابی نگه دارید.
- ایمیل اولین مدیر و یک روش امن برای تحویل رمز اولیه. از ثبت رمز در فایل راهنما، پیام گروهی یا تاریخچهٔ ترمینال خودداری کنید.
- محل رمزنگاری‌شدهٔ نگهداری نسخهٔ پشتیبان خارج از سرور، مدت نگهداری و مسئول پیگیری خطاها.
- تصمیم دربارهٔ بازخورد دمو، بازیابی رمز با ایمیل و گزارش Power BI. هر سه در تنظیمات اولیه غیرفعال هستند. برای بازیابی رمز، بعد از تست واقعی ایمیل، اطلاعات فرستنده و SMTP را به مدیر سرور بدهید. برای Power BI، مجوز مشاهدهٔ گزارش باید جداگانه بررسی شود.

## آماده‌سازی و نصب

از Ubuntu Server 24.04 LTS، دو هستهٔ پردازنده، ۴ گیگابایت RAM و حداقل ۲۰ گیگابایت فضای SSD استفاده کنید. در زمان نصب دست‌کم ۱۰ گیگابایت فضا آزاد باشد. مدیر سرور باید Docker Engine و افزونهٔ Compose نسخهٔ ۲٫۳۰ یا بالاتر را طبق [راهنمای Docker برای Ubuntu](https://docs.docker.com/engine/install/ubuntu/) نصب کند.

```bash
sudo apt update
sudo apt install -y git python3 ca-certificates curl util-linux
git clone --branch release/eforu-1.0.1 https://github.com/mo90mosleh/NamaPlatform.git
cd NamaPlatform
git switch --detach VERIFIED_RELEASE_SHA

export NAMA_INSTANCE_DIR="$HOME/nama-instances/eforu"
install -d -m 700 "$NAMA_INSTANCE_DIR"
install -m 600 deployment/self-hosted/.env.example "$NAMA_INSTANCE_DIR/.env"
install -m 600 deployment/self-hosted/profiles/eforu.json "$NAMA_INSTANCE_DIR/profile.json"
python3 -c 'import uuid; print(uuid.uuid4())'
editor "$NAMA_INSTANCE_DIR/.env"
```

به جای `VERIFIED_RELEASE_SHA` شناسهٔ انتشار تأییدشدهٔ E2A را بگذارید. در فایل `.env` مقدار `NAMA_ORG_ID` را با خروجی فرمان UUID، `NAMA_ORG_NAME` را با نام نمایشی، `NAMA_DOMAIN` را با نام دامنه و `NAMA_ORIGIN` را با نشانی کامل HTTPS بدون اسلش پایانی پر کنید. برای هر نصب `NAMA_PROJECT` و `NAMA_DEPLOYMENT_ID` مجزا تعیین کنید. تنظیمات EforU چارت سازمانی، مدیریت شاخص، حساب‌های مجاز، نامایار، ناماساز و راهنمای تعاملی را فعال می‌کند. فرایندها و OKR غیرفعال‌اند و دادهٔ نمونه به‌صورت خودکار ایجاد نمی‌شود.

```bash
deployment/self-hosted/namactl generate-secrets
deployment/self-hosted/namactl preflight
deployment/self-hosted/namactl build
deployment/self-hosted/namactl start
deployment/self-hosted/namactl health
deployment/self-hosted/namactl create-admin
deployment/self-hosted/namactl monitor
```

ایمیل و رمز اولیهٔ مدیر در درخواست تعاملی وارد می‌شوند. پس از ورود، مدیر رمز خود را تغییر دهد. برای نصب مجدد روی همین سرور، فایل تنظیمات، فایل کلیدهای خصوصی و حجم پایدار پایگاه داده را نگه دارید. برای شرکت یا نصب جدید، پوشه، شناسه و پروژهٔ مجزا بسازید. جزئیات پورت‌های محلی و نصب چند نمونه در [راهنمای فنی](README.md) آمده است.

## کارهای دوره‌ای

```bash
deployment/self-hosted/namactl health
deployment/self-hosted/namactl stop
deployment/self-hosted/namactl start
deployment/self-hosted/namactl restart
deployment/self-hosted/namactl backup
deployment/self-hosted/namactl verify-backup /absolute/path/to/backup-set
deployment/self-hosted/namactl schedule
```

فرمان `schedule` دستور فعال‌سازی تایمر را نمایش می‌دهد. مدیر سرور باید اجرای اولین پشتیبان زمان‌بندی‌شده را بررسی کند. فایل پشتیبان شامل حساب‌ها، داده‌های تجاری و تاریخچهٔ شاخص‌هاست. یک کپی رمزنگاری‌شده خارج از سرور نگه دارید. تنظیمات و کلیدهای خصوصی `.state/secrets.json` را جداگانه در محل امن نگه دارید.

برای بازیابی، پوشه و پروژهٔ جداگانه در حالت محلی با پورت‌های متفاوت تنظیم کنید. شناسهٔ نصب و سازمان باید همان مقادیر پشتیبان باشد. ابتدا `generate-secrets` و سپس، پیش از `start`، فرمان `namactl restore /absolute/path/to/backup-set` را اجرا کنید. پس از ساخت و راه‌اندازی، ورود کاربر و خواندن شاخص‌ها و تاریخچه را بررسی کنید.

برای به‌روزرسانی، شناسهٔ نسخهٔ فعلی را با `readlink "$NAMA_INSTANCE_DIR/site/current"` ثبت کنید، به کامیت تأییدشده بروید و `deployment/self-hosted/namactl upgrade` را اجرا کنید. برای برگشت به نسخهٔ برنامه، در صورت سازگاری پایگاه داده، از `namactl rollback PREVIOUS_ARTIFACT_ID` استفاده کنید. بازگردانی پایگاه داده نیازمند آزمون جداگانه و تأیید مدیر است.

## پذیرش پیش از دمو

اعتبار HTTPS و عدم دسترسی عمومی به پورت‌های داخلی را بررسی کنید. با حساب‌های آزمایشی، ورود، تغییر رمز، غیرفعال‌سازی حساب، ثبت شاخص و باقی ماندن داده پس از راه‌اندازی مجدد را آزمایش کنید. یک بار پشتیبان را در پروژهٔ جداگانه بازیابی کنید. بازیابی ایمیلی و Power BI تنها پس از آزمون واقعی و تأیید فعال شوند. قبل از پذیرش دمو دادهٔ مشتری وارد نکنید.
