# بازبینی طراحی مدیریت شاخص‌ها

بسته را از حالت فشرده خارج کنید. در همان پوشه با Python 3 دستور `python start.py` را اجرا کنید. مرورگر به [نسخهٔ محلی](http://127.0.0.1:4174/) می‌رود. برای پایان، پنجرهٔ فرمان را با Ctrl+C متوقف کنید. وقتی محدودیت امنیتی مرورگر اجازه می‌دهد، باز کردن index.html هم گزینه‌ای برای اجرای بدون نصب است.

- برای بررسی تفاوت مشاهده و ثبت عملکرد، نقش آزمایشی را عوض کنید. سمت کارشناس دو متصدی دارد. مدیر سازمان امکان ویرایش تعریف را دارد.
- در فهرست، «درصد تحقق برنامه» را باز کنید. تخصیص‌ها و سوابق را ببینید و «نمودار پیشنهادی» را بزنید. برای مقایسه دو شاخص با تناوب یکسان، نمودار ترکیبی را انتخاب کنید.
- در داشبورد، بازهٔ شمسی را تنظیم کنید و ابزارک‌ها را ویرایش یا جابه‌جا کنید. تنظیمات هر نقش مستقل است. با تغییر نقش، داده‌های مشترک سازمان آزمایشی حفظ می‌شود.
- در ورود گروهی، بازه را طوری انتخاب کنید که شروع دوره داخل آن باشد. فقط ستون مقدار را در قالب اکسل تغییر دهید. پیش از تأیید، نتیجهٔ اعتبارسنجی را بررسی کنید. داده‌های قبلی جایگزین نمی‌شوند.
- برای ثبت نظر «بازخورد» را بزنید و روی جزء موردنظر کلیک کنید. از قسمت سوابق، فایل JSON را دریافت کنید. در پنجره‌های ویرایش، ابزار بازخورد در انتهای پنجره است.

داده‌ها فقط در مرورگر ذخیره می‌شوند. از فایل و اطلاعات واقعی استفاده نکنید. برای شروع دوباره، داده‌های سایت را در یک نمایهٔ مخصوص آزمایش پاک کنید. ارتباط زنده با سامانهٔ سازمان، سطح دسترسی واقعی، هدف‌های OKR و گزارش‌های Power BI در این بسته وجود ندارد.

## Development

From presentation run `npm ci`, then `npm run build:kpi-preview`. The output is dist/kpi-review. The production entry point does not import the review. Run `npm run build` then `npm run test:e2e -- kpi-review` for browser checks. Set KPI_REVIEW_SHOTS to a separate directory for screenshots.

V2 needs authoritative assignment and cycle lookups, server authorization for both reads and writes, versioned targets and measurements, transactional duplicate handling, validated spreadsheet processing and per-account dashboard persistence.
