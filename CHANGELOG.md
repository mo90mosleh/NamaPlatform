## v1.2.1 — 2026-12-18

- در چارت سمت‌ها، موقعیت بالادست بر اساس پهنای شاخه‌های زیرمجموعه تعیین می‌شود. مدیر مشترک دپارتمان‌ها در مرکز چارت قرار می‌گیرد.
- مراحل ورود اکسل شاخص‌ها، سربرگ قالب و گزارش خطاها از رنگ سازمانی استفاده می‌کنند.

## v1.2.0 — 2026-12-18

- «خانه» جای داشبورد اصلی را می‌گیرد. نشانی قبلی حفظ شده و چیدمان شخصی با هشت نوع ویجت در دسترس است.
- کارت‌های شاخص‌ها اندازه‌های یکسان، پیش‌نمایش تغییر اندازه و عنوان دوشاخصی برای نمودار ترکیبی دارند.
- سطح‌بندی چارت، اتصال‌های مرکزی، چند سمت در فرم شخص و ورود چهارمرحله‌ای اکسل اضافه شده‌اند.
- روابط فرآیند از شناسنامه مدیریت می‌شوند. جست‌وجو، نمایار و تورهای راهنما با مسیرهای جدید هماهنگ شده‌اند.
- برای نسخهٔ متصل دمو، مهاجرت چیدمان خانه باید پیش از انتشار رابط نصب شود. بسته‌های نصب اختصاصی مسیر به‌روزرسانی جداگانه دارند.

## v1.0.1 — Local account lifecycle (2026-12-05)

- Enable person-linked accounts, explicit activation, password changes and administrator resets in the Pages demo.
- Scope personal snapshot responses to server-authorized positions and invalidate revoked sessions and refresh tokens.
- Hosted validation passed for shared Admin and Viewer login and the local account lifecycle. Native Auth requires the current password for password updates.
- The demo uses migration `20261205180827` and `nama-accounts` version 2. SMTP remains disabled. Actual SMTP delivery, native recovery delivery and external AD/SSO integration remain unverified.

## 2026-12-01 — Demo feedback fixes

- Restore Namasaz with admin-only navigation and shared OKR saves/undo checks.
- Restore company branding and all 25 unique sample portraits when the authenticated snapshot omits them.
- Show current organization goals for shared/admin accounts and preserve personal position-based access.
- Simplify and close the account menu on outside click, route change, and Escape.
- Organize chart display, structure view, and structure settings into module tabs; move department creation into settings.
- Sort OKR follow-ups by related objective and place progress in the rightmost column.
- Restore the OKR login slide and move password visibility to the right with reserved input padding.

# تاریخچه انتشار نما

## اصلاح پیشین فیلتر تاریخ دمو

- فیلتر بازهٔ تاریخ داشبورد شاخص‌ها در موبایل یک‌خطی شد. انتخاب و پاک‌کردن تاریخ در عرض‌های ۳۲۰ تا ۷۶۰ پیکسل بررسی شد.
- کامیت قبلی دمو برای بازگشت: `5a1270b0e70e0a67cccee9a8fd7362e5abc8ded3`.

## v1.0.0

نخستین نسخهٔ مبنای نما از دموی تأییدشده، شامل داشبورد و اسلایدر، چارت سازمانی، مدیریت فرآیندها، شاخص‌ها، OKR و نمایار.

- مخزن مبنا `NamaPlatform` و کامیت نسخه `3f5cc564c4b6a94ce5aee745480be62ecd428fe2` است.
- اصلاحات سازگار بعد از این نسخه در پچ‌های `v1.0.x` ثبت می‌شوند. برای هر انتشار، تغییرات، نتیجهٔ بررسی و نسخهٔ قبلی محیط مقصد ثبت می‌شود.
