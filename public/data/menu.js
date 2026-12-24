/**
 * Korean BBQ — Menu catalog (single source of truth)
 * - In-store menu prices (cents)
 * - `review`: { author, badge, rating, text } (editable per dish)
 * - `included`: dish & banchan summary text
 * - `pins`: [{ label, x, y }] Chef JK-style floating photo callout coordinates (%)
 */

export const MENU_CATEGORIES = [
  { id: 'P04', name: 'Korean BBQ', nameKo: '한식 BBQ (대표)' },
  { id: 'P01', name: 'Appetizer', nameKo: '애피타이저' },
  { id: 'P02', name: 'Dinner Entree', nameKo: '디너 메인' },
  { id: 'P03', name: 'Dinner Stew', nameKo: '디너 찌개·탕' },
  { id: 'P06', name: 'Lunch Special', nameKo: '런치 스페셜' },
  { id: 'P07', name: 'Lunch Stew', nameKo: '런치 찌개' },
  { id: 'P09', name: 'Drinks', nameKo: '음료' }
  // 데모 이후 정식 오픈 시 활성화:
  // { id: 'P05', name: 'Chef Special Hot Pot', nameKo: '셰프 스페셜 전골' },
  // { id: 'P08', name: 'Catering', nameKo: '케이터링' },
  // { id: 'P10', name: 'Dessert', nameKo: '디저트' }
];

const BBQ_BANCHAN = [
  'White Rice',
  'House Soup',
  'Scallion Salad',
  'Kimchi',
  'Bean Sprouts',
  'Seaweed Salad',
  'Cucumber Salad',
  'Dipping Sauces'
];

const STEW_BANCHAN = [
  'White Rice',
  'Kimchi',
  'Seaweed Salad',
  'Cucumber Salad',
  '5 House Banchan'
];

const ENTREE_BANCHAN = ['3 House Banchan'];

const bbqTrayPins = (mainLabel) => [
  { label: 'Free Banchan', x: 50, y: 24 },
  { label: 'House Soup', x: 81, y: 34 },
  { label: 'Steamed Rice', x: 20, y: 76 },
  { label: mainLabel, x: 58, y: 76 }
];

const stewTrayPins = (mainLabel) => [
  { label: '5 Free Banchan', x: 28, y: 48 },
  { label: 'Steamed Rice', x: 80, y: 28 },
  { label: mainLabel, x: 68, y: 70 }
];

export const MENU_ITEMS = [
  // ── P04 Marinated Grilled Korean BBQ (Signature) ────────────────
  {
    id: 'p04-la-galbi',
    category: 'P04',
    name: 'LA Galbi (Beef Short Rib)',
    nameKo: 'LA 갈비',
    description: 'Served on a hot plate with white rice & 4 banchan sides. Tender marinated beef short ribs grilled to perfection.',
    cents: 3700,
    image: '/assets/menu/la-galbi.webp',
    tags: ['signature', 'popular'],
    spicy: 0,
    included: ['LA Beef Short Ribs', ...BBQ_BANCHAN],
    pins: bbqTrayPins('LA Galbi Short Ribs'),
    review: {
      author: 'Rob Rickey',
      badge: 'Google Local Guide · 144 reviews',
      rating: 5,
      text: 'Great authentic Korean with some real comfort food favs on the menu. Large dinner portions means we left stuffed with leftovers for lunch the next day! Food arrived piping hot.'
    }
  },
  {
    id: 'p04-beef-bulgogi',
    category: 'P04',
    name: 'Beef Bulgogi',
    nameKo: '소불고기',
    description: 'Served on a hot plate with white rice & 4 banchan sides. Marinated in savory sweet soy, garlic, apple, and sesame oil sauce.',
    cents: 2900,
    image: '/assets/menu/beef-bulgogi.webp',
    tags: ['signature', 'popular'],
    spicy: 0,
    included: ['Beef Bulgogi', ...BBQ_BANCHAN],
    pins: bbqTrayPins('Beef Bulgogi'),
    review: {
      author: 'Jacob Pierzynski',
      badge: 'Google Local Guide · 18 reviews',
      rating: 5,
      text: 'One of the best Korean restaurants I’ve been to. Love the flavors and all the different fermented sides that come with the dishes. Portions are very good, almost always take some home.'
    }
  },
  {
    id: 'p04-spicy-pork',
    category: 'P04',
    name: 'Spicy Pork',
    nameKo: '제육볶음',
    description: 'Served on a hot plate with white rice & 4 banchan sides. Tender spicy marinated pork grilled to order.',
    cents: 2700,
    image: '/assets/menu/spicy-pork.webp',
    tags: ['popular'],
    spicy: 2,
    included: ['Spicy Gochujang Pork', ...BBQ_BANCHAN],
    pins: bbqTrayPins('Spicy Pork'),
    review: {
      author: 'Johnny Lee',
      badge: 'Google Review',
      rating: 5,
      text: 'Gotta give it to the people in the kitchen, Korean dishes were fabulous. Didn’t have to wait long for food to arrive boiling and skillet hot. If you have read this far, come eat here.'
    }
  },
  {
    id: 'p04-pork-belly',
    category: 'P04',
    name: 'Pork Belly (Unmarinated)',
    nameKo: '생삼겹살',
    description: 'Served on a hot plate with white rice & 4 banchan sides. Unmarinated pork belly grilled crisp and juicy.',
    cents: 2700,
    tags: ['signature'],
    spicy: 0,
    included: ['Grilled Pork Belly', ...BBQ_BANCHAN]
  },
  {
    id: 'p04-chicken-bulgogi',
    category: 'P04',
    name: 'Chicken Bulgogi',
    nameKo: '닭불고기',
    description: 'Served on a hot plate with white rice & 4 banchan sides. Marinated grilled chicken with choice of spicy or non-spicy.',
    cents: 2600,
    image: '/assets/menu/chicken-bulgogi.webp',
    tags: [],
    spicy: 1,
    choices: ['Non-Spicy', 'Spicy'],
    included: ['Grilled Chicken Bulgogi', 'Onions & Scallions', 'White Rice & 4 Banchan'],
    pins: [
      { label: 'Wok-Seared Veggies', x: 50, y: 28 },
      { label: 'Chicken Bulgogi', x: 50, y: 58 }
    ]
  },

  // ── P01 Appetizer ───────────────────────────────────────────────
  {
    id: 'p01-corn-cheese',
    category: 'P01',
    name: 'Corn Cheese',
    nameKo: '콘치즈',
    description: 'Sweet corn baked bubbling hot with melted mozzarella cheese in a cast iron skillet.',
    cents: 700,
    image: '/assets/menu/corn-cheese.webp',
    tags: ['popular'],
    spicy: 0,
    included: ['Sweet Corn', 'Melted Mozzarella', 'Cast-Iron Skillet'],
    pins: [
      { label: 'Sweet Corn & Mozzarella', x: 50, y: 48 },
      { label: 'Hot Cast-Iron Skillet', x: 50, y: 78 }
    ]
  },
  {
    id: 'p01-steamed-egg',
    category: 'P01',
    name: 'Steamed Egg in Hot Pot',
    nameKo: '계란찜',
    description: 'Fluffy, savory Korean steamed egg served piping hot in a traditional earthenware bowl.',
    cents: 500,
    image: '/assets/menu/steamed-egg.webp',
    tags: [],
    spicy: 0,
    included: ['Fluffy Steamed Egg', 'Fresh Scallions', 'Hot Earthenware Bowl'],
    pins: [
      { label: 'Fresh Scallions', x: 50, y: 34 },
      { label: 'Fluffy Steamed Egg', x: 50, y: 62 }
    ],
    review: {
      author: 'Katelyn Vereen',
      badge: 'Google Local Guide · 34 reviews',
      rating: 5,
      text: 'Some of the best Korean food outside of Korea and LA. Steamed egg creamy and fluffy. All the banchan had that halmoni mat that’s hard to find. 10/10 service, food, and atmosphere.'
    }
  },
  {
    id: 'p01-mandoo',
    category: 'P01',
    name: 'Mandoo (6pc)',
    nameKo: '군만두 (6조각)',
    description: 'Six crispy pan-fried Korean dumplings served with house soy dipping sauce.',
    cents: 800,
    image: '/assets/menu/mandoo.webp',
    tags: ['popular'],
    spicy: 0,
    included: ['6pc Pan-Fried Dumplings', 'House Soy Dipping Sauce'],
    pins: [
      { label: 'Pan-Fried Mandoo', x: 37, y: 52 },
      { label: 'House Soy Dip', x: 75, y: 52 }
    ]
  },
  {
    id: 'p01-shrimp-shumai',
    category: 'P01',
    name: 'Fried Shrimp Shumai (6pc)',
    nameKo: '새우 슈마이 (6조각)',
    description: 'Six golden fried shrimp dumplings served crisp with savory dipping sauce.',
    cents: 700,
    image: '/assets/menu/shrimp-shumai.webp',
    tags: [],
    spicy: 0,
    included: ['6pc Golden Shrimp Shumai', 'House Dipping Sauce'],
    pins: [
      { label: 'Fried Shrimp Shumai', x: 39, y: 52 },
      { label: 'Savory Dip', x: 78, y: 52 }
    ]
  },
  {
    id: 'p01-tteokbokki',
    category: 'P01',
    name: 'Tteokbokki',
    nameKo: '떡볶이',
    description: 'Chewy Korean rice cakes with fish cake, onion, and wood ear mushroom.',
    cents: 1300,
    image: '/assets/menu/tteokbokki.webp',
    tags: ['popular'],
    spicy: 2,
    options: [
      { label: 'Spicy Rice Cake', cents: 1300 },
      { label: 'Cream Rice Cake', cents: 1400 }
    ],
    included: ['Chewy Rice Cakes', 'Fish Cake', 'Wood Ear Mushroom', 'House Sauce'],
    pins: [
      { label: 'Rice Cakes & Fish Cake', x: 50, y: 50 },
      { label: 'Sweet-Spicy Glaze', x: 50, y: 74 }
    ]
  },
  {
    id: 'p01-pancake',
    category: 'P01',
    name: 'Korean Pancake (Pajeon)',
    nameKo: '해물파전 · 김치전',
    description: 'Crispy savory Korean pancake with fresh squid, shrimp, and green onion.',
    cents: 1500,
    tags: ['popular'],
    spicy: 0,
    options: [
      { label: 'Seafood', cents: 1500 },
      { label: 'Seafood & Kimchi', cents: 1600 }
    ],
    included: ['Crispy Korean Pancake', 'Squid, Shrimp & Scallions', 'Sweet Soy Dip'],
    review: {
      author: 'Johnny Lee',
      badge: 'Google Review',
      rating: 5,
      text: 'You gotta get the seafood pancake and dip it into the sweet soy sauce base sauce. Korean dishes were fabulous!'
    }
  },
  {
    id: 'p01-chicken-wings',
    category: 'P01',
    name: 'Chicken Wings (6pc)',
    nameKo: '치킨 윙 (6조각)',
    description: 'Crispy Korean chicken wings glazed in your choice of sauce.',
    cents: 1200,
    tags: ['popular'],
    spicy: 1,
    choices: ['Soy Garlic', 'Sweet & Spicy'],
    included: ['6pc Crispy Wings', 'Soy Garlic or Sweet & Spicy Glaze']
  },

  // ── P02 Dinner Entree ───────────────────────────────────────────
  {
    id: 'p02-japchae',
    category: 'P02',
    name: 'Japchae',
    nameKo: '잡채',
    description: 'Wok-fried glass noodles with cabbage, red bell pepper, onion, scallions, and beef bulgogi. Served with 3 banchan sides.',
    cents: 1800,
    image: '/assets/menu/japchae.webp',
    tags: ['popular'],
    spicy: 0,
    included: ['Sweet Potato Glass Noodles', 'Beef Bulgogi', 'Bell Peppers & Mushroom', ...ENTREE_BANCHAN],
    pins: [
      { label: 'Glass Noodles & Beef', x: 50, y: 38 },
      { label: 'Peppers, Scallions & Mushroom', x: 50, y: 68 }
    ],
    review: {
      author: 'Katelyn Vereen',
      badge: 'Google Local Guide · 34 reviews',
      rating: 5,
      text: 'Japchae super beefy with stretchy, chewy noodles. Easily beats most places in ATL. 10/10 service, food, and atmosphere.'
    }
  },
  {
    id: 'p02-chicken-katsu',
    category: 'P02',
    name: 'Chicken Katsu',
    nameKo: '치킨까스',
    description: 'Breaded and fried chicken cutlet with chef special sauce, salad, white rice, pickled radish, and Korean mashed potato.',
    cents: 2000,
    image: '/assets/menu/chicken-katsu.webp',
    tags: ['popular'],
    spicy: 0,
    included: ['Crispy Chicken Cutlet', 'Katsu Sauce', 'White Rice', 'Salad & Mashed Potato', 'Pickled Radish'],
    pins: [
      { label: 'Steamed Rice', x: 38, y: 28 },
      { label: 'Salad & Sides', x: 70, y: 54 },
      { label: 'Crispy Chicken Katsu', x: 40, y: 72 }
    ]
  },
  {
    id: 'p02-sweet-sour-chicken',
    category: 'P02',
    name: 'Sweet & Sour Chicken',
    nameKo: '탕수치킨',
    description: 'Crispy fried chicken tossed with bell peppers, onions, and pineapple in tangy house sweet & sour glaze. Served with 3 banchan sides.',
    cents: 2000,
    image: '/assets/menu/sweet-sour-chicken.webp',
    tags: [],
    spicy: 0,
    included: ['Crispy Fried Chicken', 'Pineapple, Onions & Peppers', 'Tangy Sweet & Sour Glaze', ...ENTREE_BANCHAN],
    pins: [
      { label: 'Pineapple & Peppers', x: 56, y: 32 },
      { label: 'Crispy Chicken & Glaze', x: 48, y: 60 }
    ]
  },
  {
    id: 'p02-wok-fried-udon',
    category: 'P02',
    name: 'Wok Fried Udon Noodle',
    nameKo: '볶음 우동',
    description: 'Thick udon noodles with cabbage, scallions, onions, and bell peppers. Served with 3 banchan sides.',
    cents: 1800,
    image: '/assets/menu/wok-fried-udon.webp',
    tags: [],
    spicy: 1,
    choices: ['Beef Bulgogi', 'Spicy Pork', 'Chicken', 'Veggie'],
    included: ['Thick Udon Noodles', 'Choice of Protein / Veggie', 'Wok-Seared Vegetables', ...ENTREE_BANCHAN],
    pins: [
      { label: 'Thick Udon Noodles', x: 44, y: 42 },
      { label: 'Choice of Protein', x: 64, y: 66 }
    ]
  },

  // ── P03 Dinner Stew ─────────────────────────────────────────────
  {
    id: 'p03-spicy-beef-soup',
    category: 'P03',
    name: 'Spicy Beef Soup',
    nameKo: '버섯육개장',
    description: 'Rich spicy shredded beef soup with mushrooms, scallions, and glass noodles. Served with white rice & 5 banchan sides.',
    cents: 1900,
    image: '/assets/menu/spicy-beef-soup.webp',
    tags: ['popular'],
    spicy: 2,
    included: ['Spicy Shredded Beef Soup', 'Mushrooms & Glass Noodles', ...STEW_BANCHAN],
    pins: stewTrayPins('Spicy Beef Soup')
  },
  {
    id: 'p03-kimchi-jjigae',
    category: 'P03',
    name: 'Kimchi Jjigae',
    nameKo: '김치찌개',
    description: 'Spicy kimchi stew with pork and tofu. Served with white rice & 5 banchan sides.',
    cents: 1900,
    image: '/assets/menu/kimchi-jjigae.webp',
    tags: ['popular'],
    spicy: 2,
    included: ['Aged Kimchi & Pork Stew', 'Silky Tofu', ...STEW_BANCHAN],
    pins: stewTrayPins('Kimchi & Pork Stew'),
    review: {
      author: 'Jacob Pierzynski',
      badge: 'Google Local Guide · 18 reviews',
      rating: 5,
      text: 'This place is so good! Love the flavors and all the different fermented sides that come with the dishes.'
    }
  },
  {
    id: 'p03-soon-tofu',
    category: 'P03',
    name: 'Soon Tofu',
    nameKo: '순두부찌개',
    description: 'Vegetable soft tofu stew with egg. Served with white rice & 5 banchan sides.',
    cents: 1900,
    image: '/assets/menu/soon-tofu.webp',
    tags: ['popular'],
    spicy: 2,
    choices: ['Mild', 'Medium', 'Spicy'],
    included: ['Silky Soft Tofu Stew', 'Egg & Vegetables', ...STEW_BANCHAN],
    pins: stewTrayPins('Soft Tofu Stew')
  },
  {
    id: 'p03-ox-bone-soup',
    category: 'P03',
    name: 'Ox Bone Soup',
    nameKo: '설렁탕',
    description: 'Traditional Korean beef bone soup with glass noodles and scallions in rich milky broth. Served with white rice & 5 banchan sides.',
    cents: 1900,
    image: '/assets/menu/ox-bone-soup.webp',
    tags: [],
    spicy: 0,
    included: ['Milky Ox Bone Broth', 'Tender Beef & Glass Noodles', 'Fresh Scallions', ...STEW_BANCHAN],
    pins: [
      { label: 'Fresh Scallions', x: 50, y: 32 },
      { label: 'Rich Ox Bone Broth', x: 50, y: 60 }
    ],
    review: {
      author: 'Katelyn Vereen',
      badge: 'Google Local Guide · 34 reviews',
      rating: 5,
      text: 'Seolleongtang broth was rich and not oily. All the banchan had that halmoni mat that’s hard to find. Seasoned well, but not excessive.'
    }
  },
  {
    id: 'p03-cabbage-kukbap',
    category: 'P03',
    name: 'Cabbage Kukbap',
    nameKo: '배추국밥',
    description: 'Hearty Korean beef and napa cabbage soup simmered in savory broth. Served with white rice & 5 banchan sides.',
    cents: 1900,
    image: '/assets/menu/cabbage-kukbap.webp',
    tags: [],
    spicy: 1,
    included: ['Beef & Napa Cabbage Soup', 'Savory Broth', ...STEW_BANCHAN],
    pins: [
      { label: 'Napa Cabbage & Beef', x: 50, y: 36 },
      { label: 'Savory Simmered Broth', x: 50, y: 64 }
    ]
  },
  {
    id: 'p03-dwenjang-jjigae',
    category: 'P03',
    name: 'Dwenjang Jjigae',
    nameKo: '된장찌개',
    description: 'Korean bean paste stew with zucchini, potato, onion, dry anchovy, and shrimp powder. Served with white rice & 5 banchan sides.',
    cents: 1900,
    tags: [],
    spicy: 0,
    included: ['Soybean Paste Stew', 'Zucchini, Potato & Tofu', ...STEW_BANCHAN]
  },

  // ── P06 Lunch Special ───────────────────────────────────────────
  {
    id: 'p06-bibimbap',
    category: 'P06',
    name: 'Bibimbap',
    nameKo: '비빔밥',
    description: 'Hot stone or cold bowl with carrots, radishes, bean sprouts, zucchini, egg, spinach, and mushroom. Served with 3 banchan sides.',
    cents: 1600,
    image: '/assets/menu/bibimbap.webp',
    tags: ['popular'],
    spicy: 1,
    options: [
      { label: 'Vegetable', cents: 1600 },
      { label: 'Spicy Pork', cents: 1700 },
      { label: 'Chicken Bulgogi', cents: 1700 },
      { label: 'Beef Bulgogi', cents: 1800 }
    ],
    included: ['Hot Stone Rice Bowl', 'Sunny-Side Up Egg', '6 Seasoned Vegetables', 'Choice of Protein', ...ENTREE_BANCHAN],
    pins: [
      { label: 'Seasoned Veggies', x: 54, y: 24 },
      { label: 'Choice of Protein', x: 26, y: 48 },
      { label: 'Sunny-Side Up Egg', x: 54, y: 50 },
      { label: 'Hot Stone Bowl', x: 50, y: 78 }
    ]
  },
  {
    id: 'p06-lunch-box',
    category: 'P06',
    name: 'Korean BBQ Lunch Box',
    nameKo: '코리안 BBQ 런치박스',
    description: '11:00 AM–2:30 PM (Except Sunday & Holidays). Miso soup, white rice, salad, 3pc mandoo, chef special side dish, and choice of protein.',
    cents: 1600,
    tags: ['popular'],
    spicy: 0,
    options: [
      { label: 'Chicken Bulgogi', cents: 1600 },
      { label: 'Fried Tofu Teriyaki', cents: 1600 },
      { label: 'Spicy Pork', cents: 1700 },
      { label: 'Beef Bulgogi', cents: 1900 },
      { label: 'LA Galbi (Beef Short Ribs)', cents: 2300 }
    ],
    included: ['Choice of Protein', 'Miso Soup & White Rice', 'Salad & 3pc Mandoo', 'Chef Special Side']
  },
  {
    id: 'p06-ramen',
    category: 'P06',
    name: 'Ramen',
    nameKo: '라면',
    description: 'Chewy noodles in rich spicy or mild beef broth with egg and side of radish.',
    cents: 1400,
    tags: [],
    spicy: 2,
    choices: ['Beef (Spicy)', 'Beef (Mild)', 'Spicy Pork (Spicy)', 'Chicken (Mild)'],
    included: ['Korean Ramen Noodles', 'Rich Broth & Egg', 'Pickled Radish']
  },

  // ── P07 Lunch Stew ──────────────────────────────────────────────
  {
    id: 'p07-bulgogi-stew',
    category: 'P07',
    name: 'Lunch Bulgogi Stew',
    nameKo: '런치 뚝배기불고기',
    description: 'Marinated beef stew with glass noodles, rice cake, onion, and scallion. Served with white rice & 5 banchan sides.',
    cents: 1800,
    image: '/assets/menu/bulgogi-stew.webp',
    tags: ['popular'],
    spicy: 0,
    included: ['Bulgogi Earthenware Stew', 'Glass Noodles & Rice Cakes', ...STEW_BANCHAN],
    pins: stewTrayPins('Bulgogi Stew')
  },
  {
    id: 'p07-spicy-beef-soup',
    category: 'P07',
    name: 'Lunch Spicy Beef Soup',
    nameKo: '런치 버섯육개장',
    description: 'Rich spicy shredded beef soup with mushrooms, scallions, and glass noodles. Served with white rice & 5 banchan sides.',
    cents: 1700,
    image: '/assets/menu/spicy-beef-soup.webp',
    tags: [],
    spicy: 2,
    included: ['Spicy Shredded Beef Soup', 'Mushrooms & Glass Noodles', ...STEW_BANCHAN],
    pins: stewTrayPins('Spicy Beef Soup')
  },
  {
    id: 'p07-kimchi-jjigae',
    category: 'P07',
    name: 'Lunch Kimchi Jjigae',
    nameKo: '런치 김치찌개',
    description: 'Spicy kimchi stew with pork and tofu. Served with white rice & 5 banchan sides.',
    cents: 1600,
    image: '/assets/menu/kimchi-jjigae.webp',
    tags: ['popular'],
    spicy: 2,
    included: ['Aged Kimchi & Pork Stew', 'Silky Tofu', ...STEW_BANCHAN],
    pins: stewTrayPins('Kimchi & Pork Stew')
  },
  {
    id: 'p07-ox-bone-soup',
    category: 'P07',
    name: 'Lunch Ox Bone Soup',
    nameKo: '런치 설렁탕',
    description: 'Traditional Korean beef bone soup with glass noodles in rich milky broth. Served with white rice & 5 banchan sides.',
    cents: 1600,
    image: '/assets/menu/ox-bone-soup.webp',
    tags: [],
    spicy: 0,
    included: ['Milky Ox Bone Broth', 'Tender Beef & Glass Noodles', ...STEW_BANCHAN],
    pins: [
      { label: 'Fresh Scallions', x: 50, y: 32 },
      { label: 'Rich Ox Bone Broth', x: 50, y: 60 }
    ]
  },
  {
    id: 'p07-cabbage-kukbap',
    category: 'P07',
    name: 'Lunch Cabbage Kukbap',
    nameKo: '런치 배추국밥',
    description: 'Hearty Korean beef and napa cabbage soup simmered in savory broth. Served with white rice & 5 banchan sides.',
    cents: 1700,
    image: '/assets/menu/cabbage-kukbap.webp',
    tags: [],
    spicy: 1,
    included: ['Beef & Napa Cabbage Soup', 'Savory Broth', ...STEW_BANCHAN],
    pins: [
      { label: 'Napa Cabbage & Beef', x: 50, y: 36 },
      { label: 'Savory Simmered Broth', x: 50, y: 64 }
    ]
  },

  // ── P09 Drinks ──────────────────────────────────────────────────
  {
    id: 'p09-barley-tea',
    category: 'P09',
    name: 'Korean Roasted Barley Tea (Iced)',
    nameKo: '아이스 보리차',
    description: 'Refreshing roasted Korean barley tea brewed in-house — caffeine-free and nutty.',
    cents: 300,
    tags: ['popular'],
    spicy: 0
  },
  {
    id: 'p09-milkis',
    category: 'P09',
    name: 'Milkis (Korean Creamy Soda)',
    nameKo: '밀키스',
    description: 'Chilled Korean sparkling yogurt-cream soda.',
    cents: 350,
    tags: ['popular'],
    spicy: 0
  },
  {
    id: 'p09-sikhye',
    category: 'P09',
    name: 'Sikhye (Sweet Rice Punch)',
    nameKo: '식혜',
    description: 'Traditional chilled Korean sweet malted rice drink.',
    cents: 400,
    tags: [],
    spicy: 0
  },
  {
    id: 'p09-soft-drink',
    category: 'P09',
    name: 'Soft Drink',
    nameKo: '탄산음료',
    description: 'Chilled canned soda.',
    cents: 300,
    tags: [],
    spicy: 0,
    choices: ['Coke', 'Diet Coke', 'Sprite', 'Ginger Ale']
  },
  {
    id: 'p09-iced-green-tea',
    category: 'P09',
    name: 'Iced Green Tea',
    nameKo: '아이스 녹차',
    description: 'Light, crisp unsweetened iced green tea.',
    cents: 350,
    tags: [],
    spicy: 0
  },
  {
    id: 'p09-bottled-water',
    category: 'P09',
    name: 'Bottled Water',
    nameKo: '생수',
    description: 'Chilled spring water.',
    cents: 200,
    tags: [],
    spicy: 0
  }
];

export function findMenuItem(id) {
  return MENU_ITEMS.find((it) => it.id === id) || null;
}

if (typeof window !== 'undefined') {
  window.KBBQ_MENU = { MENU_CATEGORIES, MENU_ITEMS };
}
