import { routeRegistry } from './router';
import {
  normalizedHelpQuestion,
  findProductHelp,
} from '../../supabase/functions/namayar-groq-test/product-guide';
import type { Reply } from './types';
import type { TourStep } from '../tour-steps';

export type Module = 'home' | 'chart' | 'kpi' | 'process' | 'documents' | 'reports' | 'okr' | 'management';
export type Access = { admin: boolean; demo: boolean; modern: boolean; modules: ReadonlySet<Module> };
type Requirement = 'read' | 'admin' | 'demoAdmin' | 'actuals' | 'modern';
type Task = {
  id: string;
  route: keyof typeof routeRegistry;
  module: Module;
  permission: Requirement;
  title: string;
  test: RegExp;
  steps: [string, string][];
  open?: string[];
  error?: string;
};
const profile = 'kpiProfiles',
  chart = 'chart';
const excelSteps: [string, string][] = [
  [
    'excel-select',
    'انتخاب شاخص‌ — از فهرست مجاز، سمت یا شخص و تناوب را بررسی کنید. فیلترها انتخاب‌های قبلی را پاک نمی‌کنند.',
  ],
  [
    'excel-template',
    'دریافت قالب — بازهٔ شمسی را تا امروز انتخاب کنید. از «دانلود قالب» فایل بگیرید. سربرگ فایل به رنگ سازمان است. فقط ستون زرد مقدار واقعی را پر کنید و ردیف‌های بدون مقدار را حذف کنید.',
  ],
  [
    'excel-upload',
    'بارگذاری فایل — فایل xlsx را انتخاب کنید یا در کادر رها کنید. حداکثر حجم ۲ مگابایت و سقف داده ۵۰۰۰ ردیف است.',
  ],
  [
    'excel-review',
    'بررسی و ثبت — مقدار قبلی و جدید را مقایسه کنید. اصلاح مقادیر قبلی نیاز به تأیید دارد. در پایان «تأیید ثبت گروهی» را بزنید.',
  ],
];
const excelError =
  'گزارش خطاها را بگیرید و شمارهٔ ردیف را در فایل اصلی پیدا کنید. فرمول، مقدار خالی، ردیف تکراری یا تغییر مشخصات و تاریخ شروع دوره مجاز نیست. صفر معتبر است. بعد از اصلاح دوباره بارگذاری کنید. در تعارض نسخه، صفحه را تازه‌سازی و مقدار قبلی را دوباره بررسی کنید.';
export const tasks: Task[] = [
 {id:'home-layout',title:'شخصی‌سازی خانه',module:'home',permission:'read',route:'dashboard',test:/شخصی سازی|چیدمان|ویجت|تغییر اندازه.*خانه/,steps:[['home-personalize','شخصی‌سازی را باز کنید. تغییرها ابتدا پیش‌نویس‌اند.'],['home-add-widget','نوع ویجت را انتخاب کنید و تنظیماتش را اعمال کنید.'],['home-resize','دستهٔ نقطه‌دار پایین چپ را بکشید یا با کلیدهای جهت اندازه را تغییر دهید. پیش‌نمایش با ذخیرهٔ چیدمان ثبت می‌شود.']]},
 {id:'home-links',title:'افزودن لینک و فرآیند',module:'home',permission:'read',route:'dashboard',test:/افزودن لینک|افزودن فرآیند.*خانه/,steps:[['home-personalize','شخصی‌سازی و منوی ویجت را باز کنید و تنظیمات ویجت را بزنید.'],['home-add-link','افزودن لینک، نوع مقصد، مقصد مجاز و عنوان اختیاری را انتخاب کنید.'],['home-add-process','در فرآیندهای من، افزودن فرآیند را بزنید. این انتخاب فقط به ویجت اضافه می‌شود.']]},
 {id:'home-chart',title:'نمودار منتخب و نتایج کلیدی',module:'home',permission:'read',route:'dashboard',test:/نمودار منتخب|نتایج کلیدی.*خانه/,steps:[['home-chart-select','در تنظیمات ویجت، یکی از نمودارهای «داشبورد شاخص‌ها» را انتخاب کنید.'],['home-goal','در اهداف من، ردیف هدف را باز کنید تا نتایج کلیدی مجاز را ببینید.']]},

  {
    id: 'assistant',
    title: 'راهنمای نمایار',
    module: 'home',
    permission: 'read',
    route: 'dashboard',
    test: /نمایار.*(چیست|چیه|چطور|استفاده|کار می|سوال|سؤال|راهنما)|چطور.*نمایار|راهنمای تصویری|تور آموزشی/,
    steps: [
      [
        'assistant-button',
        'نمایار را باز کنید و پرسش‌تان را با نام بخش بنویسید. در موبایل دکمه در سربرگ است. برای راهنمای همان صفحه از داخل گفتگو راهنما را اجرا کنید.',
      ],
      [
        'assistant-button',
        'برای کارهای شناخته‌شده می‌توانید مسیر یا راهنمای تصویری را انتخاب کنید. کنترل ثبت همیشه با شماست. رمز و اطلاعات محرمانه را در گفتگو وارد نکنید.',
      ],
    ],
  },
  {
    id: 'account',
    title: 'حساب من',
    module: 'home',
    permission: 'read',
    route: 'dashboard',
    test: /تغییر (رمز|گذرواژه)|رمزم.*عوض|خروج از حساب|پروفایل من|حساب کاربری من/,
    steps: [
      ['account-menu', 'منوی حساب خود را از سربرگ باز کنید. نام و نقش فعلی در این قسمت قابل بررسی است.'],
      [
        'account-menu',
        'برای تغییر رمز حساب محلی، رمز فعلی و رمز جدید را وارد کنید. برای حساب‌های خارجی از سرویس ورود خود استفاده کنید. برای پایان جلسه، خروج را بزنید.',
      ],
    ],
  },
  {
    id: 'profiles',
    title: 'شناسنامهٔ شاخص‌ها',
    module: 'kpi',
    permission: 'read',
    route: profile,
    test: /^(شناسنامه (شاخص|kpi)|فهرست شاخص|فرکانس شاخص|تناوب سنجش)/,
    steps: [
      [
        'kpi-tabs',
        'از شناسنامهٔ شاخص‌ها، نام یا کد را جست‌وجو کنید. فیلترهای سطح ارزیابی و آمادگی داده را هم بررسی کنید.',
      ],
      [
        'kpi-tabs',
        'با انتخاب ردیف، فرمول، واحد و تناوب اندازه‌گیری را ببینید. در ثبت عملکرد، تاریخ با تناوب روزانه، هفتگی، ماهانه، فصلی یا سالانهٔ همان شاخص سنجیده می‌شود.',
      ],
    ],
  },
  {
    id: 'home',
    title: 'جست‌وجو در خانه',
    module: 'home',
    permission: 'read',
    route: 'dashboard',
    test: /(?:^| )(?:خانه|home)(?: |$)|داشبورد اصلی|صفحه اصلی|جست ?و?جو.*نما|لینک سریع|میان ?بر|آخرین بازدید/,
    steps: [
      [
        'dashboard-find',
        'نام یا کد مورد را بنویسید. نوع نتیجه را از آیکون آن بشناسید و برای باز کردن انتخابش کنید.',
      ],
      [
        'home-personalize',
        'شخصی‌سازی را باز کنید. افزودن ویجت، تنظیمات، لینک و فرآیند، ترتیب و اندازه در پیش‌نویس تغییر می‌کنند. فقط ذخیره چیدمان آن‌ها را ثبت می‌کند. لغو تغییرات چیدمان قبلی را برمی‌گرداند.',
      ],
    ],
  },
  {
    id: 'colors',
    title: 'رنگ چارت',
    module: 'chart',
    route: 'chart',
    permission: 'read',
    test: /رنگ.*(چارت|سمت|دپارتمان)|چارت.*رنگ/,
    steps: [
      ['analysis', 'رنگ چارت را از عادی به واحدهای سازمانی یا تعداد فرآیندها و شاخص‌ها تغییر دهید.'],
      [
        'analysis',
        'شدت رنگ تعداد را نشان می‌دهد، نه کیفیت عملکرد. در نمای سمت، شمار شاخص مستقیم است و شمار فرآیند از واحد می‌آید.',
      ],
    ],
  },
  {
    id: 'architecture',
    title: 'معماری فرآیندها',
    module: 'process',
    route: 'architecture',
    permission: 'read',
    test: /معماری.*(جست|درخت|مرحله|لایه|کجا|نمایش)|مرور معماری/,
    steps: [
      ['process-tabs', 'معماری فرآیندها را انتخاب کنید.'],
      [
        'architecture-controls',
        'نمای مرحله‌ای یا درختی را انتخاب کنید، نام فرآیند را جست‌وجو کنید و از خلاصه به شناسنامه بروید.',
      ],
    ],
  },
  {
    id: 'apqc',
    title: 'طبقه‌بندی APQC',
    module: 'process',
    route: 'apqc',
    permission: 'read',
    test: /apqc|طبقه بندی مرجع/,
    steps: [
      ['process-tabs', 'از طبقه‌بندی APQC زبان نمایش را انتخاب کنید.'],
      ['apqc-cards', 'یک دسته را باز کنید. عدد هر کارت شمار فرآیندهای مرتبط با آن شاخه است.'],
    ],
  },
  {
    id: 'documents',
    title: 'اسناد مرجع',
    module: 'documents',
    permission: 'read',
    route: 'documents',
    test: /مستندات.*(پیدا|کجا|ببین|دانلود)|اسناد مرجع|مشاهده سند|دانلود.*(pdf|سند)/,
    steps: [
      ['documents', 'فهرست اسناد را بررسی کنید. در موبایل با عنوان یا فرآیند جست‌وجو کنید.'],
      ['documents', 'سند آموزشی یا مدل را از کارت باز کنید. دسترسی فایل به سرویس میزبان هم وابسته است.'],
    ],
  },
  {
    id: 'bi',
    title: 'گزارش‌ها',
    module: 'reports',
    permission: 'read',
    route: 'powerBi',
    test: /power ?bi|پاور ?بی ?آی|گزارش جاسازی/,
    steps: [
      ['kpi-tabs', 'در زبانهٔ Power BI گزارش را انتخاب کنید. در صورت وجود، دکمهٔ ویدئو راهنما را باز می‌کند.'],
      ['kpi-tabs', 'برای مشاهدهٔ گزارش تعبیه‌شده، دسترسی در سرویس میزبان نیز لازم است.'],
    ],
  },
  {
    id: 'builder',
    title: 'کار با نماساز',
    module: 'management',
    permission: 'demoAdmin',
    route: 'wizard',
    test: /نماساز|نما ساز/,
    steps: [
      ['builder', 'نوع آیتم را انتخاب کنید. برای ویرایش، ابتدا آیتم موجود را مشخص کنید.'],
      ['builder', 'به پرسش‌ها پاسخ دهید. قبل از ثبت، پیش‌نمایش و پاسخ‌های قبلی را بازبینی کنید.'],
    ],
  },
  {
    id: 'accounts',
    title: 'حساب‌های شخصی',
    module: 'management',
    permission: 'demoAdmin',
    route: 'users',
    test: /مدیریت کاربران|فعال سازی حساب|ساخت حساب|غیرفعال کردن حساب/,
    steps: [
      ['accounts', 'شخص و سمت‌های او را در فهرست بیابید.'],
      ['accounts', 'روش ورود و وضعیت فعال بودن حساب را بررسی کنید. رمز و لینک ورود را در گفتگو نفرستید.'],
    ],
  },
  {
    id: 'grants',
    title: 'مجوزهای سمت',
    module: 'management',
    permission: 'demoAdmin',
    route: 'access',
    test: /دسترسی سمت|مجوز سمت|تنظیم دسترسی/,
    steps: [
      ['grants', 'سمت را پیدا کنید و مجوزهای مورد نیاز را جداگانه بررسی کنید.'],
      ['grants', 'مجوزهای چند سمت با هم اعمال می‌شوند. مشاهدهٔ همهٔ شاخص‌ها به‌تنهایی مجوز ثبت نیست.'],
    ],
  },
  {
    id: 'settings',
    title: 'هویت سازمان',
    module: 'management',
    permission: 'admin',
    route: 'settings',
    test: /لوگو|رنگ سازمان|هویت بصری|تنظیمات سازمان/,
    steps: [
      ['settings', 'نام و نام نمایشی را در بخش هویت سازمان بررسی کنید.'],
      [
        'settings',
        'رنگ و لوگو را انتخاب و پیش از ذخیره بازبینی کنید. تصویر PNG، JPEG یا WebP تا ۱ مگابایت پذیرفته می‌شود.',
      ],
    ],
  },

  {
    id: 'excel',
    title: 'ورود گروهی از اکسل',
    module: 'kpi',
    route: profile,
    permission: 'actuals',
    test: /اکسل|اکسلل|اکسِل|اگسل|excel|xlsx|قالب شاخص|ورود گروهی|ثبت گروهی|چند شاخص.*(ثبت|وارد)|ثبت.*چند شاخص/,
    open: ['kpi-entry', 'bulk-tab'],
    steps: excelSteps,
    error: excelError,
  },
  {
    id: 'correct',
    title: 'اصلاح عملکرد',
    module: 'kpi',
    route: profile,
    permission: 'actuals',
    test: /(مقدار|عملکرد|شاخص).*(قبلی|اصلاح|تصحیح|تاریخچه)|اصلاح.*(شاخص|عملکرد|مقدار)/,
    open: ['kpi-entry', 'single-tab'],
    steps: [
      ['single-choice', 'در ثبت تکی، شاخص و همان تخصیص قبلی را انتخاب کنید.'],
      ['single-date', 'تاریخی در همان دوره بدهید. مقدار فعلی را بررسی کنید.'],
      ['single-value', 'مقدار درست را بنویسید و «ثبت اصلاح» را بزنید. نسخه قبلی در سابقه می‌ماند.'],
    ],
  },
  {
    id: 'actual',
    title: 'ثبت تکی عملکرد',
    module: 'kpi',
    route: profile,
    permission: 'actuals',
    test: /ثبت (تکی|مقدار|مقادیر|عملکرد)|مقدار واقعی|actual value|عملکرد.*ثبت/,
    open: ['kpi-entry', 'single-tab'],
    steps: [
      ['single-choice', 'شاخص را انتخاب کنید و در صورت وجود چند تخصیص، سمت یا شخص درست را مشخص کنید.'],
      ['single-date', 'تاریخ شمسی اندازه‌گیری را تا امروز تعیین کنید.'],
      ['single-value', 'مقدار واقعی را وارد کنید. پیش از ثبت، واحد سنجش و دوره را کنترل کنید.'],
    ],
  },
  {
    id: 'target',
    title: 'هدف شاخص',
    module: 'kpi',
    route: profile,
    permission: 'actuals',
    test: /هدف.*(شاخص|kpi)|(شاخص|kpi).*هدف گذاری|target value/,
    steps: [
      ['kpi-tabs', 'شناسنامهٔ شاخص را از فهرست باز کنید و تخصیص را انتخاب کنید.'],
      [
        'kpi-tabs',
        'در «هدف شاخص» تاریخ دوره و مقدار هدف را وارد کنید و «ذخیرهٔ هدف» را بزنید. برای اصلاح همان دوره را انتخاب کنید. جهت مطلوب شاخص باید مشخص باشد.',
      ],
    ],
  },
  {
    id: 'assignment',
    title: 'تخصیص شاخص',
    module: 'kpi',
    route: profile,
    permission: 'actuals',
    test: /(تخصیص|اختصاص|اتصال).*شاخص|شاخص.*(تخصیص|اختصاص|وصل|بدم به)/,
    open: ['new-kpi'],
    steps: [
      ['kpi-level', 'در فرم شاخص، سطح ارزیابی را روی دپارتمان یا سمت سازمانی بگذارید.'],
      [
        'kpi-level',
        'موارد مرتبط را جست‌وجو و انتخاب کنید. برای شاخص موجود از ویرایش شناسنامهٔ همان شاخص شروع کنید.',
      ],
    ],
  },
  {
    id: 'create-kpi',
    title: 'شاخص جدید',
    module: 'kpi',
    route: profile,
    permission: 'actuals',
    test: /(ایجاد|تعریف|ساخت|افزودن).*شاخص|شاخص.*(جدید|تعریف|بساز|اضافه)|create kpi/,
    open: ['new-kpi'],
    steps: [
      ['kpi-definition', 'نام، کد، فرمول، واحد و تناوب را مطابق روش سنجش وارد کنید.'],
      [
        'kpi-level',
        'سطح ارزیابی و تخصیص‌های مرتبط را مشخص کنید. وضعیت آمادگی و جهت مطلوب را پیش از ذخیره کنترل کنید.',
      ],
    ],
  },
  {
    id: 'charts',
    title: 'خواندن نمودارهای شاخص',
    module: 'kpi',
    route: 'kpis',
    permission: 'modern',
    test: /هم اندازه|اندازه.*نمودار|نمودار.*(اندازه|ترکیبی|پیشنهاد|شاخص|هدف|روند)|خط (روند|هدف)|داشبورد شاخص|trend|تناوب.*شاخص|شاخص.*تناوب/,
    steps: [
      [
        'kpi-tabs',
        'در داشبورد شاخص‌ها، دورهٔ پایش را با تناوب شناسنامه مقایسه کنید. هر نقطه به یک دورهٔ سنجش مربوط است.',
      ],
      [
        'kpi-charts',
        'برای هم‌اندازه کردن کارت‌ها، عرض و ارتفاع یکسان را در گزینه‌های نمودار انتخاب کنید یا دستگیرهٔ گوشه را تا اندازهٔ دلخواه بکشید. پیش‌نمایش هنگام رها کردن اعمال می‌شود و Escape آن را لغو می‌کند. در نمودار ترکیبی، علامت ستون و خط کنار نام هر شاخص، سری و واحد آن را مشخص می‌کند. خط نمودار مسیر تغییر مقادیر را نشان می‌دهد. برای دیدن مقدار هدف، نشانگر را روی خط‌چین هدف ببرید.',
      ],
    ],
  },
  {
    id: 'my-kpis',
    title: 'شاخص‌های سمت',
    module: 'chart',
    route: chart,
    permission: 'read',
    test: /(چطور|چجور|کجا|چگونه).*شاخص.*سمت(م| من)/,
    steps: [
      ['chart-search', 'عنوان سمت خود را در جست‌وجوی چارت بنویسید و کارت همان سمت را باز کنید.'],
      [
        'chart-focus',
        'در زبانهٔ «شاخص‌ها» پیوندهای مستقیم مجاز را می‌بینید. فرآیندها بر پایهٔ دپارتمان نمایش داده می‌شوند.',
      ],
    ],
  },
  {
    id: 'level-order',
    title: 'ترتیب سطوح سازمانی',
    module: 'chart',
    route: chart,
    permission: 'demoAdmin',
    test: /(ترتیب|جابه جا|جابجا|حذف).*(سطح|سطوح)|سطح.*(ببر|بکشم|حذف)|سطوح.*(ترتیب|جابجا)/,
    open: ['edit-chart', 'tab-levels'],
    steps: [
      [
        'level-list',
        'سطح بالاتر را با کشیدن یا پیکان بالا به ابتدای فهرست ببرید. فقط سطح بدون سمت را می‌توانید حذف کنید.',
      ],
      ['level-save', 'برای حذف سطح دارای سمت، ابتدا در زبانهٔ «سمت‌ها» سطح آن سمت‌ها را تغییر دهید. پس از حذف یا جابه‌جایی سطح، تغییرات را ذخیره کنید.'],
    ],
  },
  {
    id: 'level-assignment',
    title: 'تعیین سطح سمت',
    module: 'chart',
    route: chart,
    permission: 'demoAdmin',
    test: /سطح (?:سازمانی )?سمت|(?:تخصیص|تغییر|تعیین|انتخاب|تنظیم).*سطح.*سمت|(?:سمت.*سطح|سطح.*سمت).*(?:بدم|بدهم|تغییر|انتخاب|تعیین|تخصیص|بذار|عوض)/,
    open: ['edit-chart', 'tab-positions'],
    steps: [
      ['tab-positions', 'در زبانهٔ «سمت‌ها» سطح را هنگام تعریف یا ویرایش سمت انتخاب کنید. اگر سطح موردنظر وجود ندارد، ابتدا آن را در «سطوح سازمانی» بسازید و ذخیره کنید.'],
      ['position-search', 'عنوان سمت را جست‌وجو کنید، «ویرایش» را بزنید و «سطح سازمانی» را انتخاب و ذخیره کنید. این انتخاب برای همهٔ جایگاه‌های همان سمت در دپارتمان اعمال می‌شود و بالادست را تغییر نمی‌دهد.'],
    ],
  },
  {
    id: 'levels',
    title: 'سطوح سازمانی',
    module: 'chart',
    route: chart,
    permission: 'demoAdmin',
    test: /سطح سازمان|سطوح|هم ?ردیف|هم ?سطح|تراز.*چارت|سطح.*(سمت|چارت)|org(anizational)? level/,
    open: ['edit-chart', 'tab-levels'],
    steps: [
      ['level-list', '«افزودن سطح» را بزنید و برای هر سطح نام یکتا بگذارید. ترتیب از بالا به پایین است.'],
      ['level-save', '«ذخیره و اعمال در چارت» را بزنید. برای هم‌ردیفی، در زبانهٔ «سمت‌ها» سمت‌ها را ویرایش کنید و سطح یکسان بدهید. بدون سطح، جایگاه از گزارش‌دهی پیروی می‌کند. در چارت عمودی، بالادست در مرکز شاخهٔ زیرمجموعه‌هایش قرار می‌گیرد.'],
    ],
  },
  {
    id: 'unit',
    title: 'ساخت دپارتمان',
    module: 'chart',
    route: chart,
    permission: 'demoAdmin',
    test: /(ساخت|افزودن|تعریف|ایجاد).*(واحد|دپارتمان)|(دپارتمان|واحد).*(بساز|جدید|تعریف|اضافه)/,
    open: ['edit-chart', 'tab-units'],
    steps: [
      ['tab-units', 'فهرست دپارتمان‌ها را بررسی کنید.'],
      ['add-unit', 'افزودن واحد را بزنید، نام و در صورت نیاز کد و واحد بالادستی را وارد کنید.'],
    ],
  },
  {
    id: 'people',
    title: 'افراد',
    module: 'chart',
    route: chart,
    permission: 'demoAdmin',
    test: /چند سمت|نفر.*سمت|تعریف شخص|تخصیص سمت|افزودن شخص|شخص.*سمت|سمت.*(فرد|نفر|شخص)|کارمند.*(تعریف|اضافه)/,
    open: ['edit-chart', 'tab-people'],
    steps: [
      ['add-person', 'اگر فرد قبلاً ثبت نشده است، با افزودن شخص مشخصات او را ثبت کنید.'],
      ['tab-people','در افزودن یا ویرایش شخص حداقل یک سمت سازمانی انتخاب کنید. سمت‌های دیگر را با جست‌وجوی عنوان یا دپارتمان اضافه کنید.'],
    ],
  },
  {
    id: 'position',
    title: 'تعریف سمت',
    module: 'chart',
    route: chart,
    permission: 'demoAdmin',
    test: /(ساخت|تعریف|ایجاد|افزودن).*سمت|سمت.*(تعریف|بساز|اضافه|جدید)/,
    open: ['edit-chart', 'tab-positions'],
    steps: [
      ['tab-positions', 'سمت را جست‌وجو کنید تا جایگاه تکراری نسازید.'],
      [
        'add-position',
        'تعریف سمت را بزنید. عنوان و واحد را وارد کنید. بالادست مسیر گزارش‌دهی را مشخص می‌کند و سطح فقط جای کارت را.',
      ],
    ],
  },
  {
    id: 'fold',
    open: ['chart-positions', 'chart-diagram'],
    title: 'جمع کردن دپارتمان',
    module: 'chart',
    route: chart,
    permission: 'read',
    test: /(دپارتمان|واحد).*(جمع|ببند|باز کنم|کوچیک|ببندم)|(جمع|باز کردن|گروه بندی).*دپارتمان|collapse/,
    steps: [
      ['chart-focus', 'در «سمت‌های سازمانی» نمای «نمودار» را انتخاب کنید.'],
      [
        'department-toggle',
        'عنوان دپارتمان چندسمتی یا علامت منفی را بزنید. بالاترین سمت می‌ماند. با مثبت دوباره باز کنید. کنترل کنار هر سمت فقط شاخهٔ همان سمت را جمع می‌کند.',
      ],
    ],
  },
  {
    id: 'explore',
    open: ['chart-positions', 'chart-diagram'],
    title: 'مرور چارت',
    module: 'chart',
    route: chart,
    permission: 'read',
    test: /مسیر گزارش|گزارش دهی|زوم|بزرگ نمایی|جهت چارت|چارت.*(افقی|عمودی|جست|کار|ببین|پیدا)|org chart/,
    steps: [
      ['chart-focus', 'نوع نمایش و جهت نمودار را انتخاب کنید. با زوم و کشیدن زمینه جابه‌جا شوید.'],
      [
        'chart-search',
        'شخص، سمت یا دپارتمان را پیدا کنید. روی کارت بزنید تا مسیر بالادستی و پیوندها را ببینید.',
      ],
    ],
  },
  {
    id: 'process',
    title: 'مرور فرآیند',
    module: 'process',
    route: 'processes',
    permission: 'read',
    test: /فر[اآ]یند.*(کجا|پیدا|ببین|جست|مراحل)|شناسنامه فر[اآ]یند|raci|doa|حدود اختیار|ماتریس مسئولیت/,
    steps: [
      ['process-tabs', 'از شناسنامه‌ها شروع کنید. نام یا کد فرآیند را جست‌وجو کنید و ردیف آن را باز کنید.'],
      [
        'process-body',
        'در شناسنامه، بخش «فرآیندهای مرتبط» را باز کنید و برای رفتن به شناسنامهٔ دیگر روی نام آن بزنید. ماتریس مسئولیت‌ها (RACI)، حدود اختیار (DOA)، مستندات و آموزش به اطلاعات ثبت‌شده بستگی دارند.',
      ],
    ],
  },
  {
    id: 'kr',
    title: 'تعریف نتیجه کلیدی',
    module: 'okr',
    route: 'goals',
    permission: 'admin',
    test: /(تعریف|ایجاد|ساخت|چطور).*نتیجه ?کلیدی|نتیجه ?کلیدی.*(بساز|تعریف|اضافه)|تعریف kr|create key result/,
    steps: [
      ['okr-tabs', 'دوره را انتخاب کنید و در «اهداف و نتایج کلیدی» هدف را باز کنید.'],
      [
        'okr-goals',
        'در جزئیات هدف «تعریف نتیجه کلیدی» را بزنید. عنوان، مبنا، مقدار هدف و واحد را بررسی کنید. در صورت ارتباط، شاخص مرتبط را انتخاب کنید.',
      ],
    ],
  },
  {
    id: 'objective',
    title: 'ایجاد هدف',
    module: 'okr',
    route: 'goals',
    permission: 'admin',
    test: /هدف جدید|هدف.*(بساز|تعریف)|تعریف هدف|ایجاد هدف/,
    steps: [
      ['okr-tabs', 'دورهٔ مناسب را انتخاب کنید.'],
      [
        'okr-new',
        'هدف جدید را بزنید. سطح، عنوان و مسئول هدف را مشخص کنید. نتایج کلیدی را از جزئیات هدف اضافه کنید.',
      ],
    ],
  },
  {
    id: 'progress',
    title: 'پایش اهداف',
    module: 'okr',
    route: 'monitor',
    permission: 'admin',
    test: /check.?in|چک ?این|ثبت پیشرفت|پایش اهداف/,
    steps: [
      ['okr-tabs', 'پایش و عملکرد را در دورهٔ مورد نظر باز کنید.'],
      [
        'okr-tabs',
        'از ردیف نتیجه، ثبت پیشرفت را بزنید. مقدار و توضیح را بررسی کنید. این ثبت، عملکرد واقعی شاخص را تغییر نمی‌دهد.',
      ],
    ],
  },
  {
    id: 'okr',
    title: 'مرور اهداف',
    module: 'okr',
    route: 'goals',
    permission: 'read',
    test: /okr|او کی آر|نتایج کلیدی|نتیجه کلیدی|key result|نقشه استراتژی|ارتباط.*هدف.*شاخص/,
    steps: [
      ['okr-tabs', 'دوره را انتخاب کنید. در مرور OKR محور استراتژیک را فیلتر کنید.'],
      [
        'okr-goals',
        'نشان KR زیر هدف، نتایج را نشان می‌دهد. از جزئیات هدف، پیوند شاخص‌های مرتبط را بررسی کنید.',
      ],
    ],
  },
];
export const target = (id: string) => '[data-tour="' + id + '"]';
export function taskTour(t: Task): TourStep[] {
  return t.steps.map(([id, text], i) => ({
    selector: target(id),
    title: t.id === 'excel' ? ['انتخاب شاخص', 'دریافت قالب', 'بارگذاری فایل', 'بررسی و ثبت'][i] : t.title,
    text,
  }));
}
export function available(t: Task, a: Access) {
  return (
    pathAllowed(routeRegistry[t.route].path, a) &&
    a.modules.has(t.module) &&
    {
      read: true,
      admin: a.admin,
      demoAdmin: a.demo && a.admin,
      actuals: a.admin && a.modern,
      modern: a.modern,
    }[t.permission]
  );
}
export function pathAllowed(path: string, a: Access) {
  if (/^\/(admin|settings|namasaz)/.test(path))
    return a.admin && a.modules.has('management') && (a.demo || path === '/settings' || path === '/admin');
  if (path.includes('power-bi')) return a.modules.has('reports');
  if (path.startsWith('/okr')) return a.modules.has('okr');
  if (path.startsWith('/kpis')) return a.modules.has('kpi');
  if (path.startsWith('/process') || path === '/architecture')
    return a.modules.has('process') && (a.demo || !path.includes('governance'));
  if (path.startsWith('/organization')) return a.modules.has('chart');
  if (path.startsWith('/documents')) return a.modules.has('documents');
  return path === '/dashboard' || path === '/account' || path === '/login';
}
export function taskReply(
  question: string,
  a: Access,
  context?: { excel?: number; tab?: string; dialog?: string },
): Reply | null {
  const q = normalizedHelpQuestion(question)
    .replace(/[ً-ِ]/g, '')
    .replace(/چطوری|چجوری|چجورى/g, 'چطور');
  const restricted: Reply = {
    paragraphs: [
      'این اقدام در دسترسی فعلی شما در دسترس نیست. برای بررسی مجوز سمت خود با مدیر سازمان تماس بگیرید.',
    ],
    links: [],
    sources: [],
  };
  const here = /^(اینجا|حالا|بعدش|این مرحله|قدم بعد|این صفحه|ادامه|مرحله بعد)/;
  const current = context?.excel !== undefined && context.excel < 4 && here.test(q);
  const contextual = here.test(q) ? (context?.dialog ?? context?.tab) : undefined;
  const t =
    tasks.find((t) => t.test.test(q)) ??
    tasks.find((t) => (current ? t.id === 'excel' : t.id === contextual));
  if (/مجوز.*ثبت|اجازه.*ثبت/.test(q))
    return {
      paragraphs: [
        'مشاهدهٔ شاخص برای ثبت کافی نیست. دسترسی مدیریت و تخصیص معتبر را با مدیر سازمان بررسی کنید.',
      ],
      links: [],
      sources: [],
    };
  if (!a.admin && /کاربران|تنظیمات سازمان|ویرایش چارت|پنل مدیریت|smtp/.test(q)) return restricted;
  if (!t) {
    const help = findProductHelp(q);
    if (!a.modules.has('okr') && /اهداف سازمانی|نتیجه کلیدی/.test(q)) return restricted;
    if (
      help &&
      (!pathAllowed(help.route, a) ||
        (!a.admin && ['chart-edit', 'manual-kpi', 'position-access'].includes(help.id)))
    )
      return restricted;

    return null;
  }
  if (!available(t, a))
    return t.module === 'kpi' && a.modules.has('kpi') && t.permission === 'actuals' && !a.admin
      ? {
          paragraphs: [
            'مشاهدهٔ شاخص به‌تنهایی مجوز ثبت مقدار نیست. ثبت یا اصلاح به دسترسی مدیریت و تخصیص مجاز نیاز دارد. مجوز سمت خود را با مدیر سازمان بررسی کنید.',
          ],
          links: [],
          sources: [],
        }
      : restricted;
  const path =
    routeRegistry[t.route].label +
    (t.open?.[0] === 'edit-chart' ? ' ← ویرایش چارت' : t.open?.[0] === 'kpi-entry' ? ' ← ثبت مقادیر' : '');
  const index = current ? context?.excel : undefined;
  const paragraphs = [
    path + (t.open?.includes('tab-positions') ? ' ← سمت‌ها' : '') + ' ← ' + t.title,
    ...(index !== undefined && t.steps[index] ? [t.steps[index][1]] : t.steps.map(([, text]) => text)),
  ];
  if (t.error && /خطا|اشتباه|مشکل|نمیشه|ارور|نامعتبر|error/.test(q)) paragraphs.splice(1, 0, t.error);
  return { paragraphs, links: [], sources: [], task: t.id };
}
