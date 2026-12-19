# نتیجهٔ اعتبارسنجی این تحویل

محیط اجرا Linux در Codex Cloud با Docker محلی و PostgreSQL 17 بود. هیچ اتصال به دیتابیس واقعی برقرار نشد.

| بررسی | نتیجه |
|---|---|
| ۷ تست Python | موفق؛ محدودیت endpoint، pgpass، حذف فایل موقت، checksum، Vault، عدم افشای stderr، رد کانتینر شبکه‌دار/دارای پورت و reconciliation |
| fixture یکپارچهٔ PostgreSQL17 | موفق؛ full capture، restore، JSON/KPI/Auth و tenant staging |
| Bash syntax و Python compile و CLI help | موفق |
| TypeScript برنامه | موفق |
| npm test | ۲۰ تست موفق |
| production build و artifact validation | موفق؛ هیچ انتشار انجام نشد |
| route coverage | موفق؛ ۱۸ مسیر دقیق و ۴ خانوادهٔ مسیر |
| مجموعهٔ کامل Playwright | ۹۴ تست موفق، بدون شکست؛ حدود ۳٫۹ دقیقه |
| PowerShell5.1 | بازبینی سازگاری دستوری؛ اجرای واقعی Windows انجام نشده |

آزمون یکپارچه از fixture با دادهٔ ساختگی استفاده می‌کند. قرارداد آزمون شامل snapshot مشترک، full archive، roles export، بازیابی، جدول‌های Auth و identities، حفظ hash ساختگی، JSON snapshot/OKR، reading با مقدار صفر و null، revision، RLS/policy، محدودسازی tenant، تغییرناپذیری original و رد دادهٔ تغییریافته است. هیچ hash واقعی یا رمز حساب demo استفاده نمی‌شود.

موارد تأییدنشده: اتصال مستقیم/Session Pooler واقعی، گواهی و دسترسی source، شمارش واقعی پروژه‌ها، همهٔ افزونه‌ها و roleهای Supabase، replay مالکیت/grants، اجرای واقعی GoTrue2.184.0/PostgREST13.0.4، فایل‌های Storage، پیکربندی Edge/Auth و دادهٔ مرورگر مالک. کنارگذاشتن Vault در unit test فهرست آرشیو بررسی شده و روی extension واقعی Supabase اجرا نشده است.

فرمان‌های تکرار آزمون toolkit از ریشهٔ مخزن:

```bash
python3 -m unittest discover -s ops/database-migration-toolkit/tests -q
python3 ops/database-migration-toolkit/tests/integration.py
bash -n ops/database-migration-toolkit/run.sh
python3 -m py_compile ops/database-migration-toolkit/toolkit.py
```

فرمان‌های برنامه از `presentation`: `npm run typecheck`، `npm test`، `npm run build`، `node scripts/check-route-coverage.mjs` و `NAMA_CHROMIUM_PATH=/usr/bin/chromium npm run test:e2e`. وابستگی‌های نصب‌شدهٔ همان نسخه در workspace استفاده شدند؛ dependency یا lockfile تغییر نکرد.
