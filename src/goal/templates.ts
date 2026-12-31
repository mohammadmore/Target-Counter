import type { GoalConfig, GoalTexts, Lang, VizType } from './types';

export interface Template {
  id: string;
  name: string;
  description: string;
  viz: VizType;
  paletteId: string;
  features?: Partial<GoalConfig['features']>;
  texts: Record<Lang, Partial<GoalTexts>>;
}

/** Starting points for common uses: texts, style and colours. Everything stays editable. */
export const TEMPLATES: Template[] = [
  {
    id: 'sales',
    name: 'هدف فروش',
    description: 'عقربه، سهم تیم‌ها و نمودار روند',
    viz: 'gauge',
    paletteId: 'gold',
    features: { trend: true },
    texts: {
      fa: { title: 'هدف فروش این فصل', unit: 'تومان', callToAction: 'فروش بعدی را چه کسی ثبت می‌کند؟' },
      ar: { title: 'هدف مبيعات هذا الفصل', unit: 'تومان', callToAction: 'من سيسجّل البيعة التالية؟' },
      en: { title: 'This Quarter’s Sales Target', unit: 'Toman', callToAction: 'Who closes the next sale?' },
    },
  },
  {
    id: 'charity',
    name: 'کمپین خیریه',
    description: 'مخزن مایع برای جمع‌آوری کمک',
    viz: 'liquid',
    paletteId: 'emerald',
    texts: {
      fa: { title: 'با هم می‌سازیم', vizLabel: 'جمع‌آوری‌شده', unit: 'تومان', remainingText: 'مانده تا تکمیل هزینه ({target})', callToAction: 'هر کمکی، هرچند کوچک، ما را نزدیک‌تر می‌کند.', celebrationTitle: 'هزینه کامل شد!', celebrationBody: 'با همراهی شما خیرین عزیز\nاین طرح ممکن شد', afterGoal: 'سپاس از همراهی شما' },
      ar: { title: 'معًا نبنيها', vizLabel: 'تم جمعه', unit: 'تومان', remainingText: 'المتبقي لاكتمال المبلغ ({target})', callToAction: 'كل تبرع، مهما كان صغيرًا، يقرّبنا أكثر.', celebrationTitle: 'اكتمل المبلغ!', celebrationBody: 'بفضل دعمكم الكريم\nأصبح هذا المشروع ممكنًا', afterGoal: 'شكرًا لدعمكم' },
      en: { title: 'Building It Together', vizLabel: 'Raised', unit: 'Toman', remainingText: 'left to cover the cost ({target})', callToAction: 'Every contribution brings us closer.', celebrationTitle: 'Fully funded!', celebrationBody: 'Thanks to your support\nthis project is happening', afterGoal: 'Thank you for your support' },
    },
  },
  {
    id: 'signup',
    name: 'ثبت‌نام رویداد',
    description: 'شمارندهٔ ظرفیت باقی‌مانده',
    viz: 'counter',
    paletteId: 'ocean',
    texts: {
      fa: { title: 'ثبت‌نام رویداد', subtitle: 'ظرفیت: {target} {unit}', unit: 'نفر', remainingText: 'جای خالی باقی مانده', callToAction: 'جای خود را همین حالا رزرو کنید.', celebrationTitle: 'ظرفیت تکمیل شد!', celebrationBody: 'از استقبال شما سپاسگزاریم', afterGoal: 'منتظر دیدار شما هستیم' },
      ar: { title: 'التسجيل في الفعالية', subtitle: 'السعة: {target} {unit}', unit: 'شخص', remainingText: 'أماكن متبقية', callToAction: 'احجز مكانك الآن.', celebrationTitle: 'اكتمل العدد!', celebrationBody: 'شكرًا لإقبالكم', afterGoal: 'ننتظر لقاءكم' },
      en: { title: 'Event Registration', subtitle: 'Capacity: {target} {unit}', unit: 'people', remainingText: 'places left', callToAction: 'Reserve your place now.', celebrationTitle: 'Sold out!', celebrationBody: 'Thank you for the great response', afterGoal: 'See you there' },
    },
  },
  {
    id: 'production',
    name: 'تولید و پروژه',
    description: 'مسیر مرحله‌به‌مرحله تا تحویل',
    viz: 'journey',
    paletteId: 'silver',
    features: { trend: true },
    texts: {
      fa: { title: 'مسیر تولید', unit: 'واحد', vizLabel: 'تولیدشده', callToAction: 'کیفیت و سرعت، با هم.', celebrationTitle: 'سفارش کامل شد!', afterGoal: 'آمادهٔ سفارش بعدی' },
      ar: { title: 'مسار الإنتاج', unit: 'وحدة', vizLabel: 'تم إنتاجه', callToAction: 'الجودة والسرعة معًا.', celebrationTitle: 'اكتمل الطلب!', afterGoal: 'جاهزون للطلب التالي' },
      en: { title: 'Production Progress', unit: 'units', vizLabel: 'Produced', callToAction: 'Quality and speed, together.', celebrationTitle: 'Order complete!', afterGoal: 'Ready for the next order' },
    },
  },
  {
    id: 'members',
    name: 'جذب مشتری یا عضو',
    description: 'حلقهٔ پیشرفت برای رشد جامعه',
    viz: 'ring',
    paletteId: 'royal',
    texts: {
      fa: { title: 'خانوادهٔ ما بزرگ‌تر می‌شود', unit: 'عضو', vizLabel: 'اعضای جدید', callToAction: 'یک دوست را دعوت کنید.', afterGoal: 'به همهٔ اعضای جدید خوش‌آمد می‌گوییم' },
      ar: { title: 'عائلتنا تكبر', unit: 'عضو', vizLabel: 'أعضاء جدد', callToAction: 'ادعُ صديقًا.', afterGoal: 'نرحّب بجميع الأعضاء الجدد' },
      en: { title: 'Our Community Is Growing', unit: 'members', vizLabel: 'New members', callToAction: 'Invite a friend.', afterGoal: 'Welcome to all our new members' },
    },
  },
];
