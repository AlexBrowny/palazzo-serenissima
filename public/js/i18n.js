// Строки интерфейса на русском и узбекском (латиница).
const I18N = {
  ru: {
    title: 'Мебель на заказ: планировщик комнаты',
    plannerTitle: 'Планировщик комнаты',
    brand: 'Palazzo Serenissima',
    navHouse: 'Дом',
    navParking: 'Парковка',
    navPlanner: 'Планировщик',
    room: 'Комната',
    width: 'Ширина, см',
    length: 'Длина, см',
    height: 'Высота, см',
    apply: 'Применить',
    addFurniture: 'Добавить мебель',
    item: 'Предмет',
    add: 'Добавить',
    placed: 'Мебель в комнате',
    empty: 'Пока пусто',
    rotate: 'Повернуть 90°',
    find: 'Найти место',
    delete: 'Удалить',
    hint: 'Перетащите мебель мышью. R — поворот, Delete — удалить.',
    cm: 'см',

    wall_left: 'Выходит за левую стену на {cm} см',
    wall_right: 'Выходит за правую стену на {cm} см',
    wall_top: 'Выходит за верхнюю стену на {cm} см',
    wall_bottom: 'Выходит за нижнюю стену на {cm} см',
    height_over: 'Выше потолка на {cm} см',
    overlap: 'Пересекается с: {name}',

    placedOk: '«{name}» стоит на месте: x = {x} см, y = {y} см',
    returned: 'Предмет возвращён на последнее допустимое место.',
    roomApplied: 'Комната {w} × {l} см, высота {h} см',
    someInvalid: 'Не помещается: {names}. Предметы отмечены красным.',
    badRoom: 'Размеры комнаты должны быть целыми числами от 1 до 10000 см',
    badItem: 'Размеры предмета должны быть целыми числами от 1 до 10000 см',
    selectFirst: 'Сначала выберите предмет в списке или на плане',
    noPlaceHeight: 'Места нет: не хватает {cm} см по высоте комнаты',
    noPlaceBoth: 'Места нет: не хватает {w} см по ширине или {l} см по длине',
    noPlaceW: 'Места нет: не хватает {w} см по ширине',
    noPlaceL: 'Места нет: не хватает {l} см по длине',
    noPlaceAny: 'Места нет: свободного места для предмета не осталось',
    notAdded: 'Предмет не добавлен.',
    removed: '«{name}» удалён',

    walkTitle: 'Прогулка по комнате',
    userHeight: 'Ваш рост, см',
    enter3d: 'Войти в комнату 3D',
    hudTitle: 'Комната в 3D',
    hudHelp: 'Кликните, чтобы начать. Мышь — смотреть, WASD или стрелки — ходить, Shift — бегом, Esc — отпустить мышь.',
    hudStart: 'Начать',
    exit3d: 'Выйти',
    loading: 'Загрузка моделей…',
    eyeInfo: 'Высота глаз: {eye} см',
    tooTall: 'Вы выше комнаты: глаза на {eye} см, потолок {room} см. Камера опущена под потолок.',
    badHeight: 'Рост должен быть целым числом от 100 до 230 см',
    noSpawn: 'Негде встать: вся комната занята мебелью',
    previewHint: 'Тяните мышью — вращать, колесо — приблизить, правая кнопка — сдвинуть',
  },
  uz: {
    title: 'Buyurtma mebel: xona rejasi',
    plannerTitle: 'Xona rejalashtiruvchisi',
    brand: 'Palazzo Serenissima',
    navHouse: 'Uy',
    navParking: 'Avtoturargoh',
    navPlanner: 'Rejalashtiruvchi',
    room: 'Xona',
    width: 'Eni, sm',
    length: 'Uzunligi, sm',
    height: 'Balandligi, sm',
    apply: "Qo'llash",
    addFurniture: "Mebel qo'shish",
    item: 'Buyum',
    add: "Qo'shish",
    placed: 'Xonadagi mebel',
    empty: "Hozircha bo'sh",
    rotate: '90° burish',
    find: 'Joy topish',
    delete: "O'chirish",
    hint: "Mebelni sichqoncha bilan suring. R — burish, Delete — o'chirish.",
    cm: 'sm',

    wall_left: 'Chap devordan {cm} sm chiqib ketdi',
    wall_right: "O'ng devordan {cm} sm chiqib ketdi",
    wall_top: 'Yuqori devordan {cm} sm chiqib ketdi',
    wall_bottom: 'Pastki devordan {cm} sm chiqib ketdi',
    height_over: 'Shiftdan {cm} sm baland',
    overlap: '{name} bilan ustma-ust tushdi',

    placedOk: "«{name}» joylashtirildi: x = {x} sm, y = {y} sm",
    returned: "Buyum oxirgi to'g'ri joyiga qaytarildi.",
    roomApplied: 'Xona {w} × {l} sm, balandligi {h} sm',
    someInvalid: "Sig'madi: {names}. Buyumlar qizil bilan belgilangan.",
    badRoom: "Xona o'lchamlari 1 dan 10000 sm gacha butun son bo'lishi kerak",
    badItem: "Buyum o'lchamlari 1 dan 10000 sm gacha butun son bo'lishi kerak",
    selectFirst: "Avval ro'yxatdan yoki rejadan buyumni tanlang",
    noPlaceHeight: "Joy yo'q: xona balandligi {cm} sm yetishmaydi",
    noPlaceBoth: "Joy yo'q: eni bo'yicha {w} sm yoki uzunligi bo'yicha {l} sm yetishmaydi",
    noPlaceW: "Joy yo'q: eni bo'yicha {w} sm yetishmaydi",
    noPlaceL: "Joy yo'q: uzunligi bo'yicha {l} sm yetishmaydi",
    noPlaceAny: "Joy yo'q: buyum uchun bo'sh joy qolmadi",
    notAdded: "Buyum qo'shilmadi.",
    removed: "«{name}» o'chirildi",

    walkTitle: "Xona bo'ylab sayr",
    userHeight: "Bo'yingiz, sm",
    enter3d: '3D xonaga kirish',
    hudTitle: "Xona 3D ko'rinishda",
    hudHelp: "Boshlash uchun bosing. Sichqoncha — qarash, WASD yoki strelkalar — yurish, Shift — yugurish, Esc — sichqonchani bo'shatish.",
    hudStart: 'Boshlash',
    exit3d: 'Chiqish',
    loading: 'Modellar yuklanmoqda…',
    eyeInfo: "Ko'z balandligi: {eye} sm",
    tooTall: "Siz xonadan balandsiz: ko'z {eye} sm, shift {room} sm. Kamera shift ostiga tushirildi.",
    badHeight: "Bo'y 100 dan 230 sm gacha butun son bo'lishi kerak",
    noSpawn: "Turishga joy yo'q: butun xona mebel bilan band",
    previewHint: "Sichqoncha bilan torting — aylantirish, g'ildirak — yaqinlashtirish, o'ng tugma — surish",
  },
};

let currentLang = 'ru';

function t(key, params) {
  const dict = I18N[currentLang] || I18N.ru;
  let s = dict[key] != null ? dict[key] : I18N.ru[key] != null ? I18N.ru[key] : key;
  if (params) s = s.replace(/\{(\w+)\}/g, (m, k) => (params[k] != null ? params[k] : m));
  return s;
}

function setLang(lang) {
  currentLang = I18N[lang] ? lang : 'ru';
  document.documentElement.lang = currentLang;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  document.title = t(document.documentElement.dataset.title || 'title');
  document.querySelectorAll('[data-lang]').forEach((b) => {
    b.classList.toggle('active', b.dataset.lang === currentLang);
  });
}
