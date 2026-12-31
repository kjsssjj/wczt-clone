// Runs independently of the app bundle so the loading screen uses the saved language on a slow connection.
(() => {
  const loader = document.getElementById('startup-loader')
  if (!loader) return

  let language
  try {
    language = localStorage.getItem('tuce.uiLocale') || localStorage.getItem('i18n_locale_code')
  } catch {
    return
  }

  // Title, progress, retry button, delayed loading message.
  const copy = {
    'zh-TW': ['正在準備工作區', '正在載入資源，即將就緒', '重新載入', '載入時間較長，可以嘗試重新載入。'],
    'zh-HK': ['正在準備工作區', '正在載入資源，即將完成', '重新載入', '載入需時較長，你可以再試一次。'],
    en: ['Preparing your workspace', 'Loading resources. Almost ready.', 'Reload', 'Loading is taking longer. You can try again.'],
    vi: ['Đang chuẩn bị không gian làm việc', 'Đang tải tài nguyên. Sắp xong.', 'Tải lại', 'Quá trình tải đang mất nhiều thời gian. Bạn có thể thử lại.'],
    ko: ['작업 공간을 준비하는 중', '리소스를 불러오는 중입니다. 곧 완료됩니다.', '새로고침', '불러오는 데 시간이 걸리고 있습니다. 다시 시도할 수 있습니다.'],
    ja: ['ワークスペースを準備しています', 'リソースを読み込んでいます。まもなく完了します。', '再読み込み', '読み込みに時間がかかっています。再度お試しください。'],
    de: ['Arbeitsbereich wird vorbereitet', 'Ressourcen werden geladen. Fast fertig.', 'Neu laden', 'Das Laden dauert länger. Sie können es erneut versuchen.'],
    es: ['Preparando tu espacio de trabajo', 'Cargando recursos. Ya casi está.', 'Volver a cargar', 'La carga está tardando más de lo habitual. Puedes volver a intentarlo.'],
    ms: ['Menyediakan ruang kerja anda', 'Memuatkan sumber. Hampir siap.', 'Muat semula', 'Pemuatan mengambil masa lebih lama. Anda boleh mencuba semula.'],
    lo: ['ກຳລັງກະກຽມພື້ນທີ່ເຮັດວຽກ', 'ກຳລັງໂຫຼດຂໍ້ມູນ. ໃກ້ຈະສຳເລັດແລ້ວ.', 'ໂຫຼດໃໝ່', 'ການໂຫຼດໃຊ້ເວລາດົນ. ທ່ານສາມາດລອງໃໝ່ໄດ້.'],
    my: ['အလုပ်နေရာကို ပြင်ဆင်နေသည်', 'လိုအပ်သော ဖိုင်များကို ရယူနေသည်။ ပြီးလုနီးပါပြီ။', 'ပြန်ဖွင့်ရန်', 'ဖိုင်များ ရယူရာတွင် အချိန်ကြာနေသည်။ ပြန်ကြိုးစားနိုင်ပါသည်။'],
    fil: ['Inihahanda ang iyong workspace', 'Nilo-load ang mga resource. Malapit na.', 'I-reload', 'Mas matagal kaysa karaniwan ang pag-load. Maaari mong subukan ulit.'],
    id: ['Menyiapkan ruang kerja Anda', 'Memuat sumber daya. Hampir selesai.', 'Muat ulang', 'Pemuatan memakan waktu lebih lama. Anda dapat mencoba lagi.'],
    hi: ['आपका कार्यक्षेत्र तैयार किया जा रहा है', 'संसाधन लोड हो रहे हैं। बस तैयार है।', 'फिर से लोड करें', 'लोड होने में समय लग रहा है। आप फिर से कोशिश कर सकते हैं।'],
    ar: ['جارٍ تحضير مساحة العمل', 'جارٍ تحميل الموارد. اكتمل التحميل تقريبًا.', 'إعادة التحميل', 'يستغرق التحميل وقتًا أطول من المعتاد. يمكنك المحاولة مرة أخرى.'],
    bn: ['আপনার কর্মক্ষেত্র প্রস্তুত করা হচ্ছে', 'রিসোর্স লোড হচ্ছে। প্রায় শেষ।', 'আবার লোড করুন', 'লোড হতে বেশি সময় লাগছে। আপনি আবার চেষ্টা করতে পারেন।'],
    th: ['กำลังเตรียมพื้นที่ทำงาน', 'กำลังโหลดทรัพยากร ใกล้เสร็จแล้ว', 'โหลดใหม่', 'การโหลดใช้เวลานานกว่าปกติ คุณสามารถลองอีกครั้งได้'],
    ru: ['Подготовка рабочего пространства', 'Загрузка ресурсов. Почти готово.', 'Обновить', 'Загрузка занимает больше времени, чем обычно. Попробуйте ещё раз.']
  }

  const tag = String(language || '').replace(/_/g, '-').toLowerCase()
  const aliases = { 'zh-tw': 'zh-TW', 'zh-hant': 'zh-TW', 'zh-hant-tw': 'zh-TW', 'zh-hk': 'zh-HK', 'zh-hant-hk': 'zh-HK', tl: 'fil' }
  const base = tag.split('-')[0]
  const code = aliases[tag] || aliases[base] || base
  if (!Object.hasOwn(copy, code)) return
  const [title, progress, retry, slow] = copy[code]
  loader.lang = code
  loader.dir = code === 'ar' ? 'rtl' : 'ltr'
  loader.setAttribute('aria-label', title)
  loader.querySelector('.boot-title').textContent = title
  loader.querySelector('.boot-subtitle').textContent = loader.dataset.slow === 'true' ? slow : progress
  loader.querySelector('.boot-retry').textContent = retry
  loader.dataset.slowMessage = slow
})()
