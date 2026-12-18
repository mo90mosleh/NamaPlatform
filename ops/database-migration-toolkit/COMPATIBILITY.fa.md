# گزارش سازگاری و مرز مهاجرت

## شواهد و نسخه‌ها

مبنای این شاخه `origin/main` در `34945c7a25b81bbd24bf4c25e2e724d0ea74f0c7`، نسخهٔ محصول **1.2.1** است. بررسی تجاری صرفاً با خواندن refs انجام شد:

| مرجع | SHA |
|---|---|
| feature/modular-core-infrastructure | b6cf8b351883dde0751dd161b9e3f9f20c82f9e8 |
| release/eforu-1.0.1 | afeb2d8388a523a2dd8617580be5a555db043b6d |

Supabase MCP احرازشده در ابزارهای این نشست موجود نبود. هیچ query میزبان، backup واقعی، اتصال Windows/VPS، تغییر role یا تغییر رمز انجام نشد. شمارش‌های زیر **اطلاعات اعلام‌شدهٔ مالک** هستند، نه نتیجهٔ آزمون این شاخه:

| منبع | شمارش اعلام‌شده |
|---|---|
| Demo | 10 شخص، 10 سمت، 10 KPI، 130 reading، 28 objective، 36 KR، 3 حساب Auth |
| Rassan | 71 شخص، 74 سمت، 68 تخصیص، 75 process node، 45 profile، 44 KPI، 92 پیوند سند، 1 حساب Auth |
| هر دو | صفر Vault secret، صفر وابستگی شناسایی‌شدهٔ Vault، صفر Storage object |

## منابع داده و تفاوت معماری

| منبع | محتوای لازم برای انتقال / بررسی |
|---|---|
| `public.nama_demo_snapshot` | دادهٔ سازمانی Demo در JSON؛ شمارش جدول به‌تنهایی کافی نیست. persons، positions، nodes، profiles، documents و kpis در inventory جدا شمارش می‌شوند. |
| OKR | نام منبع واقعی در migrations، `public.nama_demo_okr` است؛ `portfolio` و `initial_portfolio` هر دو در archive می‌مانند. objectives، keyResults و cycles فعلی در شمارش معنایی بررسی می‌شوند. |
| `nama_demo_private` | readings و profileهای KPI v1.1.0، period/revision/subject و نگاشت سازمان. صرفاً کپی snapshot، readings جدید را منتقل نمی‌کند. |
| account lifecycle و preferences | نگاشت person ↔ auth user، وضعیت فعال، provider، دسترسی سمت‌ها، session policies، preferences، Home و quick links؛ همهٔ شِماهای غیرسیستمی dump می‌شوند. |
| `presentation/schema.sql` | مدل نرمال public: organizations، persons، positions، assignments، process_nodes/profiles/relations/models، documents، RACI/authority، KPI و measurements. |
| legacy `public.users` / `public.sessions` | hash رمز و token_hash معماری قدیمی؛ **معادل `auth.users`/GoTrue نیستند**. نباید حساب تکراری یا مدل احراز هویت موازی ساخته شود. |
| `auth` | users، identities، sessions، refresh_tokens و migrationهای GoTrue. UUID و hash رمز باید بدون reset حفظ شوند؛ انتقال session نیازمند تصمیم امنیتی جداگانه است. |
| `supabase_migrations` | ledger میزبان باید برای بازیابی اصلی کامل حفظ شود؛ نام فایل migration در repo الزاماً نسخهٔ ledger واقعی میزبان نیست. |
| `storage` و اسناد خارجی | dump شامل metadata است. object bytes و فایل مقصد URL خارجی داخل SQL نیستند. در صورت غیرصفر بودن باید جداگانه تهیه شوند. |
| `nama_commercial` و `portal_memberships` | targets، target/actual revisions، capabilities/entitlements و هویت تجاری در branchهای تجاری. نگاشت Demo به این ساختار هنوز با یک dump حل نمی‌شود. |

## داده‌های فقط مرورگر

`demo-store.ts` و providerها نشان می‌دهند حالت local می‌تواند دادهٔ تغییرکرده را مستقل از SQL نگه دارد. منابع مهم شامل `nama-demo-edits-v1`، `nama-demo-kpi-v110:<org>/<user>`، `nama-demo-kpi-definitions-v110:<org>`، `nama-okr-workspace-v1:<org>`، `nama-quick-links-v1` و `nama-home-v1:<owner>` هستند. history، feedback، تنظیم نمودار و گفت‌وگو نیز ممکن است local باشند. حالت shared از endpointهای DB استفاده می‌کند و باید برای هر deployment مشخص شود.

کلیدهای ذخیره‌سازی قرارداد migration نیستند. export با برنامه و هویت همان مالک، با انتخاب داده‌های مجاز انجام شود. session token، refresh token و cache حساب دیگر منتقل نشوند. ابزار این شاخه بدون مرورگر مالک نمی‌تواند این داده‌ها را بازیابی کند و هیچ دادهٔ ساختگی برای پرکردن آنها تولید نمی‌کند.

## سازگاری هدف و موارد مسدودکننده

در `release/eforu-1.0.1` فایل `deployment/self-hosted/compose.yaml` و migration runner بررسی شدند. معماری از PostgreSQL17، GoTrue2.184.0، PostgREST13.0.4، gateway/Edge runtime و volumeهای مستقل استفاده می‌کند. toolkit هیچ‌کدام را نصب یا تغییر نمی‌دهد.

1. **Auth schema**: dump میزبان Supabase ممکن است با schema مورد انتظار GoTrue2.184.0 متفاوت باشد. باید نسخه و columns/indexes/constraints واقعی، identities و migration ledger با مقصد خالی تطبیق داده شوند. UUID، bcrypt و provider metadata حفظ شوند. آزمون ورود واقعی، فعال/غیرفعال‌سازی، refresh/revocation و تغییر رمز پس از نگاشت لازم است. fixture فقط حفظ دادهٔ Auth را تأیید می‌کند، نه صحت ورود GoTrue.
2. **role و RLS**: معماری تجاری roleهای anon، authenticated، service_role، supabase_auth_admin و nama_api را نیاز دارد. مجوز ایجاد role در این کار وجود ندارد. آرشیو global roles و grants حفظ می‌شود اما replay نمی‌شود. rehearsal خام ممکن است به‌خاطر policyهای roleهای موجودنباشنده شکست بخورد. ACL/ownerها، SECURITY DEFINER search_path، bypassrls و JWT claims باید در محیط آزمایشِ از پیش آماده، جدا تأیید شوند؛ موفقیت data reconciliation مجوز عبور از این مرحله نیست.
3. **extensions**: `supabase_vault` در صورت خالی و بدون وابستگی قابل کنارگذاشتن از TOC مشتق است. سایر افزونه‌ها خودکار حذف نمی‌شوند. دادهٔ غیرخالی extension-owned capture را ناقص می‌کند تا export تخصصی بررسی شود؛ حذف خاموش مجاز نیست. SQL دینامیک و وابستگی بیرون DB نیازمند بررسی اپراتور است.
4. **ledgerها**: `nama_migrations.applied` تجاری دارای ordinal/path/sha256 است و با `supabase_migrations.schema_migrations` یکسان نیست. لیست تجاری `deployment/db/migrations.txt` شامل bootstrap helpers، schema/security/pages-auth/kpi-org-links و commercial01–08 است. ledger مبدأ را به‌عنوان ledger مقصد جعل یا جایگزین نکنید.
5. **پیکربندی بیرون SQL**: JWT secrets، AES-GCM key، Auth redirects، SMTP، Edge secrets، gateway و origins در dump کامل نمی‌شوند. هیچ کلیدی در این تحویل نیست. تنظیمات مقایسه و ارجاع امن اسرار لازم‌اند. فایل `nama_instance` متعلق به هویت deployment مقصد است و نباید از استقرار دیگری جایگزین شود.
6. **تبدیل داده**: مدل JSON Demo و مدل public نرمال به mapping صریح و importer تراکنشی تجاری نیاز دارند؛ مستقل از نسخهٔ PG. روابط KPI چندسمتی، revisions، شخص/حساب، OKR و targets باید حفظ شوند. این ادغام هنوز در این بسته پیاده نشده است.
7. **Rassan tenant scope**: export staging فقط org `8847c22d-0282-5b07-80b1-d34bc41a4efa` را انتخاب می‌کند. org `a0000000-0000-4000-8000-000000000001` فقط از مشتق کنار گذاشته می‌شود. مجموعهٔ کامل هر دو در original محفوظ است. unscoped و FK غیرمستقیم، Auth و JSON تا بررسی mapping وارد staging نمی‌شوند. artifacts ناقص علامت می‌خورند و آمادهٔ production معرفی نمی‌شوند.
8. **ایزولاسیون مقصد**: هیچ restore روی DB یا volume موجود EforU/NamaConsole نباید اجرا شود. فرمان restore این toolkit فقط container دارای label مخصوص، بدون port binding و شبکهٔ none را هدف می‌گیرد. مرز پذیرش، آزمایش و بازبینی است نه cutover.

## محتوای پشتیبان و معیار پذیرش

- `database.dump`، `roles.sql`، `schema.sql` و `archive.toc` اصل دست‌نخورده هستند. مالکیت، policy، functions، ledger و Auth داخل آرشیو باقی می‌مانند.
- `inventory.json` شامل extension، نقش‌ها بدون password در metadata، owner/ACL، FK، RLS، policy، تعریف functions/views، counts و fingerprint ردیف‌هاست؛ این فایل نیز خصوصی است.
- pg_dump و شمارش‌ها از یک exported snapshot خواندنی استفاده می‌کنند. global roles مستقل مشاهده می‌شوند؛ change freeze برای سازگاری کامل محیط لازم است.
- checksumها integrity فایل را کنترل می‌کنند، نه هویت امضاکننده یا محرمانگی. original قابل بازنویسی نیست؛ هر تلاش output جدید لازم دارد.
- archive داده و sequenceها/large objects را طبق رفتار استاندارد pg_dump نگه می‌دارد. rehearsal فعلی جدول‌ها و RLS را reconcile می‌کند؛ sequence state، large object bytes، ownership، ACL، extension behavior و Auth runtime تأیید سرتاسری نشده‌اند.
- خروجی `environment_complete=false` تا تکمیل checklist انسانی باقی می‌ماند. `complete=false` در staging تجاری عمداً نشانهٔ مانع نگاشت است.

## مراحل باقی‌ماندهٔ مالک

1. از Surface با دستورهای README برای هر پروژه اصل پشتیبان را در پوشهٔ رمزگذاری‌شده بگیرید؛ endpoint و TLS را بررسی کنید.
2. manifest و checksumها و شمارش‌های معنایی را با آمار اعلام‌شده تطبیق دهید؛ تفاوت را قبل از ادامه بررسی کنید.
3. Auth/Edge/config، browser-only data و هر Storage object احتمالی را طبق checklist تکمیل کنید.
4. rehearsal PG17 را اجرا کنید. اگر role/extension کم بود، گزارش توقف را برای آماده‌سازی محیط آزمایشِ مورد تأیید استفاده کنید؛ نه تغییر خودکار source/production.
5. staging Rassan را تولید کنید، mapping تجاری جدول‌های باقی‌مانده و Auth را نهایی کنید، سپس تست مجوزهای واقعی و ورود GoTrue/PostgREST در محیط جداگانه اجرا شود.
6. برنامهٔ cutover، rollback و deployment جداگانه بازبینی و مجاز شود. این PR مجوز یا ابزار اجرای production cutover نیست.
