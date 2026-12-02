## v1.0.1 — NamaPlatform account lifecycle candidate

- Prepare person-linked user accounts, administrator and personal password dialogs, and SMTP-based recovery.
- Add a Supabase Edge Function and session-aware database policies for management and authentication.
- Display the centralized application version on login and in the desktop sidebar.
- Keep SMTP and email recovery off until a compatible relay is configured. Password changes and administrator resets use Supabase Auth independently.
- Preserve the existing `v1.0.0` tag. The v1.0.1 tag and Pages rollout are pending hosted authentication and migration validation.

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
