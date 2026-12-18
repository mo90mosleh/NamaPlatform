import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { tasks, taskReply, taskTour, available } from '../portal/namayar/tasks.ts';
import { routeRegistry } from '../portal/namayar/router.ts';
import { hasTour } from '../portal/tour-steps.ts';
import { topics } from '../supabase/functions/namayar-groq-test/product-guide.ts';

const modules = new Set(['chart', 'home', 'process', 'kpi', 'okr', 'reports', 'documents', 'management']);
const access = { admin: true, demo: true, modern: true, modules };
test('guidance IDs, modules, routes, permissions and targets remain registered', () => {
  const source = readdirSync('portal', { recursive: true })
    .filter((f) => f.endsWith('.tsx'))
    .map((f) => readFileSync('portal/' + f, 'utf8'))
    .join('\n');
  const ids = new Set();
  for (const topic of topics) assert.ok(hasTour(topic.route.split('?')[0]), topic.id);
  for (const task of tasks) {
    assert.ok(task.id && !ids.has(task.id));
    ids.add(task.id);
    assert.ok(available(task, access), task.id);
    assert.ok(!available(task, { ...access, modules: new Set() }));
    const path = routeRegistry[task.route].path.split('?')[0];
    assert.ok(
      (hasTour(path) && readFileSync('portal/App.tsx', 'utf8').includes(path)) ||
        (task.route === 'apqc' && hasTour(path)),
      path,
    );
    assert.ok(taskTour(task).length >= 2);
    for (const id of [...task.steps.map((s) => s[0]), ...(task.open ?? [])]) {
      const key = id.startsWith('tab-') ? id.slice(4) : id;
      const literal =
        source.includes('data-tour="' + id + '"') ||
        source.includes('tour="' + id + '"') ||
        source.includes("tour:'" + id + "'");
      const dynamic = id.startsWith('tab-')
        ? source.includes('data-tour={"tab-"+id}') && source.includes("'" + key + "'")
        : [...source.matchAll(/data-tour=\{([^}]+)\}/g)].some(
            ([, expr]) => expr.includes("'" + id + "'") || expr.includes('"' + id + '"'),
          );
      assert.ok(literal || dynamic, task.id + ' missing ' + id);
    }
  }
});
test('natural Persian, synonyms, access restrictions and contextual wizard hints', () => {
  const questions = {
    'نمایار چطور کار میکنه؟': 'assistant',
    'تغییر گذرواژه': 'account',
    'فهرست شاخص‌ها': 'profiles',
    'چطور سطح سمت رو عوض کنم؟': 'level-assignment',
    'تخصیص سطح به سمت‌ها': 'level-assignment',
    'چطوری به یه سمت سطح سازمانی بدم؟': 'level-assignment',
    'ترتیب سطوح سازمانی': 'level-order',
    'چگونگی ثبت مقدار': 'actual',
    'تعریف هدف': 'objective',
    'مرور معماری': 'architecture',
    'سمت جدید': 'position',
    'تعریف واحد': 'unit',
    'افزودن شخص': 'people',
    'رنگ چارت': 'colors',
    'جهت چارت': 'explore',
    'شاخص جدید': 'create-kpi',
    'چجوری اکسل شاخص‌هامو وارد کنم؟': 'excel',
    'از کجا قالب اكسل بگيرم؟': 'excel',
    'چطوری چند شاخص رو با هم ثبت کنم؟': 'excel',
    'چرا فایل اگسل من خطا میده؟': 'excel',
    'چطور مقدار قبلی شاخص رو اصلاح کنم؟': 'correct',
    'چطور سطح سازمانی تعریف کنم؟': 'levels',
    'چرا سمت‌ها توی چارت هم‌ردیف نیستن؟': 'levels',
    'چطوری یه دپارتمان رو جمع کنم؟': 'fold',
    'چطور شاخص‌های مربوط به سمتم رو ببینم؟': 'my-kpis',
    'چطوری هدف شاخص رو تغییر بدم؟': 'target',
    'چطوری یک نتیجه کلیدی تعریف کنم؟': 'kr',
    'شخصی سازی': 'home-layout',
    'افزودن لینک': 'home-links',
    'نمودار منتخب': 'home-chart',
    'لینک سریع': 'home',
    'خانه': 'home',
    'Home': 'home',
    'داشبورد اصلی': 'home',
    'داشبورد شاخص‌ها': 'charts',
    'جستجو در نما': 'home',
    'چطوری نمودارها رو هم اندازه کنم؟':'charts',
    'چطور اندازه نمودار رو تغییر بدم؟':'charts',
    'چطوری به یه نفر چند سمت بدم؟':'people',
    'چرا موقع تعریف شخص باید سمت انتخاب کنم؟':'people',
    'فرآیندهای مرتبط رو از کجا ببینم؟':'process',
    'چطور نمودار ترکیبی رو بخونم؟':'charts',
    'حدود اختیار': 'process',
    APQC: 'apqc',
    'اسناد مرجع': 'documents',
    PowerBI: 'bi',
    نماساز: 'builder',
    'تغییر لوگو': 'settings',
    'مدیریت کاربران': 'accounts',
    'مجوز سمت': 'grants',
    'خط روند': 'charts',
    'تخصیص شاخص': 'assignment',
    'چطور سمت بسازم': 'position',
    'ثبت پیشرفت': 'progress',
    OKR: 'okr',
  };
  assert.deepEqual(new Set(Object.values(questions)), new Set(tasks.map((t) => t.id)));
  for (const [q, id] of Object.entries(questions)) {
    assert.equal(taskReply(q, access)?.task, id, q);
    assert.ok(!taskReply(q, { ...access, modules: new Set() })?.task);
  }
  assert.match(taskReply('تغییر سطح سمت', access).paragraphs[0], /ویرایش چارت ← سمت‌ها/);
  assert.ok(!taskReply('تغییر سطح سمت', { ...access, admin: false }).task);
  assert.match(taskReply('چرا اجازه ثبت مقدار ندارم؟', { ...access, admin: false }).paragraphs[0], /مدیر/);
  assert.ok(!taskReply('excel', { ...access, modern: false }).task);
  assert.match(taskReply('حالا چی؟', access, { excel: 2 }).paragraphs.join(' '), /بارگذاری فایل/);
  assert.match(taskReply('چرا فایل اکسل من خطا میده؟', access).paragraphs.join(' '), /گزارش خطاها/);
});
