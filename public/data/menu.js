/**
 * Korean BBQ (1170 Woodruff Rd, Greenville, SC 29607) — Menu catalog (single source of truth)
 * - Exact prices in cents from the attached in-store menu boards
 * - 15 unique deduplicated Korean BBQ studio photos cropped from the attached grids
 * - `pins`: [{ label, x, y }] floating photo callout coordinates (%)
 */

export const MENU_CATEGORIES = [
  { id: 'BBQ', name: 'Korean BBQ', nameKo: '한식 BBQ' },
  { id: 'SOUP', name: 'Soups, Stews & Fish', nameKo: '찌개 · 탕 · 생선' },
  { id: 'CLASSIC', name: 'Rice, Noodles & Pancakes', nameKo: '밥 · 전 · 일품' },
  { id: 'LUNCH', name: 'Lunch Box Specials', nameKo: '런치박스 · 화–금 11–2:30' },
  { id: 'SIDE', name: 'Side Dishes', nameKo: '사이드' },
  { id: 'DRINK', name: 'Beverages', nameKo: '음료 · 주류' }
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
  'House Banchan'
];

const sizzlingPins = (mainLabel) => [
  { label: mainLabel, x: 50, y: 48 },
  { label: 'Sizzling Cast-Iron Plate', x: 50, y: 74 }
];

const lunchBoxPins = (mainLabel, dumplingLabel = 'Japchae & Dumpling') => [
  { label: dumplingLabel, x: 30, y: 34 },
  { label: 'Fresh Salad', x: 72, y: 32 },
  { label: mainLabel, x: 32, y: 66 },
  { label: 'Steamed Rice', x: 72, y: 66 }
];

export const MENU_ITEMS = [
  // ── BBQ: Korean BBQ ──────────────────────────────────────────────
  {
    id: 'bbq-galbi',
    category: 'BBQ',
    name: 'Galbi',
    nameKo: '갈비',
    description: 'Grilled prime beef short ribs marinated in Korean sauce.',
    cents: 2595,
    image: '/assets/menu/galbi.webp',
    tags: ['signature', 'popular'],
    spicy: 0,
    included: ['Prime Beef Short Ribs', ...BBQ_BANCHAN],
    pins: sizzlingPins('LA Galbi Short Ribs')
  },
  {
    id: 'bbq-bulgogi',
    category: 'BBQ',
    name: 'Bulgogi',
    nameKo: '불고기',
    description: 'Tender boneless prime beef marinated in Korean sauce.',
    cents: 1695,
    image: '/assets/menu/bulgogi.webp',
    tags: ['popular'],
    spicy: 0,
    included: ['Marinated Prime Beef', ...BBQ_BANCHAN],
    pins: sizzlingPins('Beef Bulgogi & Veggies')
  },
  {
    id: 'bbq-maewoon-bulgogi',
    category: 'BBQ',
    name: 'Maewoon Bulgogi',
    nameKo: '매운불고기',
    description: 'Tender boneless prime beef marinated in spicy Korean sauce.',
    cents: 1695,
    tags: ['popular'],
    spicy: 2,
    included: ['Spicy Marinated Prime Beef', ...BBQ_BANCHAN]
  },
  {
    id: 'bbq-dweji-bulgogi',
    category: 'BBQ',
    name: 'Dweji Bulgogi',
    nameKo: '돼지불고기',
    description: 'Pork marinated in spicy Korean sauce.',
    cents: 1595,
    image: '/assets/menu/dweji-bulgogi.webp',
    tags: ['popular'],
    spicy: 2,
    included: ['Spicy Marinated Pork', ...BBQ_BANCHAN],
    pins: sizzlingPins('Spicy Marinated Pork')
  },
  {
    id: 'bbq-chicken-bulgogi',
    category: 'BBQ',
    name: 'Chicken Bulgogi',
    nameKo: '닭불고기',
    description: 'Chicken marinated in spicy Korean sauce.',
    cents: 1595,
    tags: ['popular'],
    spicy: 1,
    included: ['Spicy Marinated Chicken', 'Onions & Scallions', 'House Banchan']
  },
  {
    id: 'bbq-shrimp-bulgogi',
    category: 'BBQ',
    name: 'Shrimp Bulgogi',
    nameKo: '새우불고기',
    description: 'Shrimp marinated in spicy Korean sauce.',
    cents: 1845,
    tags: [],
    spicy: 1,
    included: ['Spicy Marinated Shrimp', ...BBQ_BANCHAN]
  },
  {
    id: 'bbq-shrimp-teriyaki',
    category: 'BBQ',
    name: 'Shrimp Teriyaki',
    nameKo: '새우테리야키',
    description: 'Shrimp marinated in teriyaki sauce.',
    cents: 1845,
    tags: [],
    spicy: 0,
    included: ['Teriyaki Shrimp', ...BBQ_BANCHAN]
  },
  {
    id: 'bbq-chicken-teriyaki',
    category: 'BBQ',
    name: 'Chicken Teriyaki',
    nameKo: '치킨테리야키',
    description: 'Chicken grilled in teriyaki sauce.',
    cents: 1650,
    image: '/assets/menu/chicken-teriyaki.webp',
    tags: [],
    spicy: 0,
    included: ['Grilled Teriyaki Chicken', ...BBQ_BANCHAN],
    pins: sizzlingPins('Grilled Teriyaki Chicken')
  },
  {
    id: 'bbq-chicken',
    category: 'BBQ',
    name: 'BBQ Chicken',
    nameKo: '바베큐치킨',
    description: 'Grilled BBQ chicken marinated in Korean sauce.',
    cents: 1650,
    tags: [],
    spicy: 0,
    included: ['Korean BBQ Chicken', ...BBQ_BANCHAN]
  },

  // ── SOUP: Soups, Stews & Fish ────────────────────────────────────
  {
    id: 'soup-galbi-tang',
    category: 'SOUP',
    name: 'Galbi Tang',
    nameKo: '갈비탕',
    description: 'Prime beef short rib soup.',
    cents: 1650,
    image: '/assets/menu/galbi-tang.webp',
    tags: [],
    spicy: 0,
    included: ['Prime Beef Short Rib Soup', ...STEW_BANCHAN],
    pins: [
      { label: 'Prime Beef Short Rib Broth', x: 50, y: 48 },
      { label: 'Hot Stone Bowl', x: 50, y: 78 }
    ]
  },
  {
    id: 'soup-ugeogi-galbi-tang',
    category: 'SOUP',
    name: 'Ugeogi Galbi Tang',
    nameKo: '우거지갈비탕',
    description: 'Prime beef short rib soup with cabbage.',
    cents: 1650,
    tags: [],
    spicy: 0,
    included: ['Beef Short Rib & Cabbage Soup', 'Savory Broth', ...STEW_BANCHAN]
  },
  {
    id: 'soup-yukgejang',
    category: 'SOUP',
    name: 'Yukgejang',
    nameKo: '육개장',
    description: 'Spicy soup with shredded beef and vegetables.',
    cents: 1550,
    tags: ['popular'],
    spicy: 2,
    included: ['Spicy Shredded Beef Soup', 'Vegetables', ...STEW_BANCHAN]
  },
  {
    id: 'soup-gamja-tang',
    category: 'SOUP',
    name: 'Gamja Tang',
    nameKo: '감자탕',
    description: 'Pork rib soup with potatoes and vegetables.',
    cents: 1595,
    image: '/assets/menu/gamja-tang.webp',
    tags: [],
    spicy: 1,
    included: ['Pork Rib Soup', 'Potatoes & Vegetables', ...STEW_BANCHAN],
    pins: [
      { label: 'Enoki & Scallions', x: 60, y: 26 },
      { label: 'Pork Rib & Potato', x: 44, y: 48 },
      { label: 'Hot Stone Bowl', x: 50, y: 78 }
    ]
  },
  {
    id: 'soup-gamja-jeongol',
    category: 'SOUP',
    name: 'Gamja Jeongol (Min. 2 Orders)',
    nameKo: '감자전골',
    description: 'Potato stew with pork ribs and vegetables. $18.95 per order (minimum of 2 orders).',
    cents: 3790,
    tags: [],
    spicy: 1,
    options: [
      { label: 'For 2 Orders', cents: 3790 },
      { label: 'For 3 Orders', cents: 5685 },
      { label: 'For 4 Orders', cents: 7580 }
    ],
    included: ['Pork Ribs Hot Pot', 'Potatoes & Vegetables', 'Shared Table Pot']
  },
  {
    id: 'soup-godeungeo-gui',
    category: 'SOUP',
    name: 'Godeungeo Gui',
    nameKo: '고등어구이',
    description: 'Grilled mackerel. Please allow extra preparation time.',
    cents: 1650,
    tags: [],
    spicy: 0,
    included: ['Grilled Mackerel', ...STEW_BANCHAN]
  },
  {
    id: 'soup-godeungeo-jorim',
    category: 'SOUP',
    name: 'Godeungeo Jorim',
    nameKo: '고등어조림',
    description: 'Mackerel simmered in spicy sauce with vegetables. Please allow extra preparation time.',
    cents: 1895,
    tags: ['popular'],
    spicy: 2,
    included: ['Braised Spicy Mackerel', 'Radish & Vegetables', ...STEW_BANCHAN]
  },
  {
    id: 'soup-soon-tofu',
    category: 'SOUP',
    name: 'Soon Tofu',
    nameKo: '순두부찌개',
    description: 'Silken tofu soup with seafood or pork (spicy level 1–5 — note exact level in Kitchen Note).',
    cents: 1350,
    image: '/assets/menu/soon-tofu.webp',
    tags: ['popular'],
    spicy: 2,
    choices: [
      'Seafood · Mild (1–2)',
      'Seafood · Medium (3)',
      'Seafood · Spicy (4–5)',
      'Pork · Mild (1–2)',
      'Pork · Medium (3)',
      'Pork · Spicy (4–5)'
    ],
    included: ['Silken Soft Tofu Stew', 'Seafood or Pork', ...STEW_BANCHAN],
    pins: [
      { label: 'Silken Soft Tofu Stew', x: 50, y: 50 },
      { label: 'Hot Stone Bowl', x: 50, y: 78 }
    ]
  },
  {
    id: 'soup-kimchee-jjige',
    category: 'SOUP',
    name: 'Kimchee Jjige',
    nameKo: '김치찌개',
    description: 'Kimchee and sliced pork soup.',
    cents: 1295,
    tags: [],
    spicy: 2,
    included: ['Kimchee & Sliced Pork Stew', 'Tofu', ...STEW_BANCHAN]
  },
  {
    id: 'soup-dwenjang-jjige',
    category: 'SOUP',
    name: 'Dwenjang Jjige',
    nameKo: '된장찌개',
    description: 'Soybean paste soup.',
    cents: 1295,
    tags: ['popular'],
    spicy: 0,
    included: ['Soybean Paste Stew', 'Tofu & Vegetables', ...STEW_BANCHAN]
  },
  {
    id: 'soup-ddukmandooguk',
    category: 'SOUP',
    name: 'Ddukmandooguk',
    nameKo: '떡만두국',
    description: 'Rice cake and dumpling soup in beef broth.',
    cents: 1395,
    tags: [],
    spicy: 0,
    included: ['Rice Cakes & Dumplings', 'Rich Beef Broth', ...STEW_BANCHAN]
  },

  // ── CLASSIC: Rice, Noodles & Pancakes ────────────────────────────
  {
    id: 'classic-dolsot-bibimbab',
    category: 'CLASSIC',
    name: 'Dolsot Bibimbab*',
    nameKo: '돌솥비빔밥',
    description: 'Shredded beef, vegetables and fried egg on rice with spicy sauce in hot stoneware.',
    cents: 1350,
    image: '/assets/menu/dolsot-bibimbab.webp',
    tags: ['popular'],
    spicy: 1,
    included: ['Hot Stoneware Bowl', 'Shredded Beef & Veggies', 'Fried Egg', 'Spicy Sauce'],
    pins: [
      { label: 'Seasoned Veggies', x: 54, y: 24 },
      { label: 'Beef Bulgogi', x: 28, y: 42 },
      { label: 'Fried Egg', x: 48, y: 50 },
      { label: 'Hot Stone Bowl', x: 50, y: 80 }
    ]
  },
  {
    id: 'classic-bibimbab',
    category: 'CLASSIC',
    name: 'Bibimbab*',
    nameKo: '비빔밥',
    description: 'Shredded beef, vegetables and fried egg on rice with spicy sauce.',
    cents: 1250,
    tags: ['popular'],
    spicy: 1,
    included: ['Steamed Rice Bowl', 'Shredded Beef & Veggies', 'Fried Egg', 'Spicy Sauce']
  },
  {
    id: 'classic-haemool-pajeon',
    category: 'CLASSIC',
    name: 'Haemool Pajeon',
    nameKo: '해물파전',
    description: 'Seafood and vegetable pancake.',
    cents: 1650,
    image: '/assets/menu/haemool-pajeon.webp',
    tags: ['popular'],
    spicy: 0,
    included: ['Crispy Seafood Pancake', 'Green Onions & Veggies', 'Soy Dipping Sauce'],
    pins: [
      { label: 'Seafood & Scallion Pancake', x: 44, y: 48 },
      { label: 'Soy Dipping Sauce', x: 84, y: 78 }
    ]
  },
  {
    id: 'classic-kimchee-jeon',
    category: 'CLASSIC',
    name: 'Kimchee Jeon',
    nameKo: '김치전',
    description: 'Kimchee pancake.',
    cents: 1450,
    tags: [],
    spicy: 1,
    included: ['Crispy Kimchee Pancake', 'Soy Dipping Sauce']
  },
  {
    id: 'classic-ojinguh-bokeum',
    category: 'CLASSIC',
    name: 'Ojinguh Bokeum',
    nameKo: '오징어볶음',
    description: 'Squid and vegetables stir fried in spicy Korean sauce.',
    cents: 1650,
    tags: ['popular'],
    spicy: 2,
    included: ['Spicy Stir-Fried Squid', 'Vegetables', ...STEW_BANCHAN]
  },
  {
    id: 'classic-jjambong',
    category: 'CLASSIC',
    name: 'Jjambong',
    nameKo: '짬뽕',
    description: 'Seafood and vegetable spicy soup with noodles.',
    cents: 1415,
    image: '/assets/menu/jjambong.webp',
    tags: ['popular'],
    spicy: 2,
    included: ['Spicy Seafood Broth', 'Fresh Noodles & Vegetables'],
    pins: [
      { label: 'Spicy Seafood Broth', x: 62, y: 34 },
      { label: 'Shrimp & Mussel', x: 46, y: 52 }
    ]
  },
  {
    id: 'classic-ddukbokki',
    category: 'CLASSIC',
    name: 'Ddukbokki',
    nameKo: '떡볶이',
    description: 'Rice cake and vegetables simmered in spicy sauce.',
    cents: 1295,
    image: '/assets/menu/ddukbokki.webp',
    tags: [],
    spicy: 2,
    included: ['Chewy Rice Cakes', 'Vegetables', 'Spicy Gochujang Sauce'],
    pins: [
      { label: 'Rice Cakes & Fish Cake', x: 50, y: 48 },
      { label: 'Spicy Korean Sauce', x: 50, y: 72 }
    ]
  },
  {
    id: 'classic-kimchee-bokeumbab',
    category: 'CLASSIC',
    name: 'Kimchee Bokeumbab*',
    nameKo: '김치볶음밥',
    description: 'Fried rice with kimchee.',
    cents: 1345,
    image: '/assets/menu/kimchee-bokeumbab.webp',
    tags: [],
    spicy: 1,
    included: ['Kimchee Fried Rice', 'Fried Egg'],
    pins: [
      { label: 'Fried Egg', x: 50, y: 44 },
      { label: 'Kimchee Fried Rice', x: 50, y: 70 }
    ]
  },
  {
    id: 'classic-yachae-bokeumbab',
    category: 'CLASSIC',
    name: 'Yachae Bokeumbab*',
    nameKo: '야채볶음밥',
    description: 'Fried rice with vegetables.',
    cents: 1345,
    tags: [],
    spicy: 0
  },
  {
    id: 'classic-bokeumbab',
    category: 'CLASSIC',
    name: 'Bokeumbab*',
    nameKo: '볶음밥',
    description: 'Fried rice with chicken, beef or shrimp.',
    cents: 1450,
    tags: [],
    spicy: 0,
    choices: ['Chicken', 'Beef', 'Shrimp']
  },
  {
    id: 'classic-japchaebab',
    category: 'CLASSIC',
    name: 'Japchaebab',
    nameKo: '잡채밥',
    description: 'Clear noodles stir fried with vegetables and beef over rice.',
    cents: 1495,
    tags: [],
    spicy: 0,
    included: ['Sweet Potato Glass Noodles', 'Beef & Vegetables', 'Steamed Rice']
  },
  {
    id: 'classic-gimbab',
    category: 'CLASSIC',
    name: 'Gimbab',
    nameKo: '김밥',
    description: 'Rice and vegetables rolled up in dried seaweed.',
    cents: 845,
    tags: ['popular'],
    spicy: 0
  },
  {
    id: 'classic-tuigim-mandoo',
    category: 'CLASSIC',
    name: 'Tuigim Mandoo (8pcs.)',
    nameKo: '튀김만두',
    description: 'Deep fried potstickers (8 pieces).',
    cents: 895,
    tags: ['popular'],
    spicy: 0,
    included: ['8pc Deep-Fried Potstickers', 'House Soy Dip']
  },

  // ── LUNCH: Lunch Box Specials (Tue–Fri 11:00am–2:30pm) ───────────
  {
    id: 'lunch-galbi',
    category: 'LUNCH',
    name: 'Galbi Lunch Box',
    nameKo: '갈비박스',
    description: 'Tue–Fri 11:00am–2:30pm. Grilled prime beef short ribs marinated in Korean sauce.',
    cents: 1450,
    image: '/assets/menu/lunch-galbi.webp',
    tags: ['popular'],
    spicy: 0,
    included: ['Galbi', 'White Rice', 'Salad', 'Japchae', 'Fried Dumpling'],
    pins: lunchBoxPins('Galbi Short Ribs')
  },
  {
    id: 'lunch-bulgogi',
    category: 'LUNCH',
    name: 'Bulgogi Lunch Box',
    nameKo: '불고기박스',
    description: 'Tue–Fri 11:00am–2:30pm. Tender boneless prime beef marinated in Korean sauce.',
    cents: 1050,
    image: '/assets/menu/lunch-bulgogi.webp',
    tags: ['popular'],
    spicy: 0,
    included: ['Beef Bulgogi', 'White Rice', 'Salad', 'Japchae', 'Fried Dumpling'],
    pins: lunchBoxPins('Beef Bulgogi')
  },
  {
    id: 'lunch-maewoon-bulgogi',
    category: 'LUNCH',
    name: 'Maewoon Bulgogi Lunch Box',
    nameKo: '매운불고기박스',
    description: 'Tue–Fri 11:00am–2:30pm. Tender boneless prime beef marinated in spicy Korean sauce.',
    cents: 1050,
    tags: ['popular'],
    spicy: 2
  },
  {
    id: 'lunch-dweji-bulgogi',
    category: 'LUNCH',
    name: 'Dweji Bulgogi Lunch Box',
    nameKo: '돼지불고기박스',
    description: 'Tue–Fri 11:00am–2:30pm. Pork marinated in spicy Korean sauce.',
    cents: 1015,
    tags: ['popular'],
    spicy: 2
  },
  {
    id: 'lunch-chicken-bulgogi',
    category: 'LUNCH',
    name: 'Chicken Bulgogi Lunch Box',
    nameKo: '닭불고기박스',
    description: 'Tue–Fri 11:00am–2:30pm. Chicken marinated in spicy Korean sauce.',
    cents: 1015,
    tags: [],
    spicy: 1
  },
  {
    id: 'lunch-shrimp-bulgogi',
    category: 'LUNCH',
    name: 'Shrimp Bulgogi Lunch Box',
    nameKo: '새우불고기박스',
    description: 'Tue–Fri 11:00am–2:30pm. Shrimp marinated in spicy Korean sauce.',
    cents: 1095,
    image: '/assets/menu/lunch-shrimp-bulgogi.webp',
    tags: [],
    spicy: 1,
    included: ['Shrimp Bulgogi', 'White Rice', 'Salad', 'Japchae', 'Fried Dumplings'],
    pins: lunchBoxPins('Shrimp Bulgogi', 'Japchae & Dumplings')
  },
  {
    id: 'lunch-shrimp-teriyaki',
    category: 'LUNCH',
    name: 'Shrimp Teriyaki Lunch Box',
    nameKo: '새우테리야키박스',
    description: 'Tue–Fri 11:00am–2:30pm. Shrimp marinated in teriyaki sauce.',
    cents: 1095,
    tags: [],
    spicy: 0
  },
  {
    id: 'lunch-chicken-teriyaki',
    category: 'LUNCH',
    name: 'Chicken Teriyaki Lunch Box',
    nameKo: '치킨테리야키박스',
    description: 'Tue–Fri 11:00am–2:30pm. Chicken grilled in teriyaki sauce.',
    cents: 1015,
    tags: [],
    spicy: 0
  },
  {
    id: 'lunch-bbq-chicken',
    category: 'LUNCH',
    name: 'BBQ Chicken Lunch Box',
    nameKo: '바베큐치킨박스',
    description: 'Tue–Fri 11:00am–2:30pm. Grilled BBQ chicken marinated in Korean sauce.',
    cents: 1015,
    tags: [],
    spicy: 0
  },

  // ── SIDE: Side Dishes ────────────────────────────────────────────
  {
    id: 'side-dish',
    category: 'SIDE',
    name: 'Side Dish',
    nameKo: '반찬 추가',
    description: 'Extra house side dish.',
    cents: 150,
    tags: [],
    spicy: 0
  },
  {
    id: 'side-lettuce',
    category: 'SIDE',
    name: 'Lettuce',
    nameKo: '상추',
    description: 'Fresh lettuce wraps.',
    cents: 300,
    tags: [],
    spicy: 0
  },
  {
    id: 'side-rice',
    category: 'SIDE',
    name: 'Bowl of Rice',
    nameKo: '공기밥',
    description: 'Steamed white rice.',
    cents: 200,
    tags: [],
    spicy: 0
  },
  {
    id: 'side-egg-drop-soup',
    category: 'SIDE',
    name: 'Egg Drop Soup',
    nameKo: '계란국',
    description: 'Warm savory egg drop soup.',
    cents: 300,
    tags: [],
    spicy: 0
  },
  {
    id: 'side-sauce',
    category: 'SIDE',
    name: 'Sauce',
    nameKo: '소스',
    description: 'Extra dipping sauce.',
    cents: 20,
    tags: [],
    spicy: 0
  },

  // ── DRINK: Beverages ─────────────────────────────────────────────
  {
    id: 'drink-fountain-soda',
    category: 'DRINK',
    name: 'Fountain Soda',
    nameKo: '탄산음료',
    description: 'Pepsi, Diet Pepsi, Sierra Mist, Dr. Pepper, Lemonade, Mountain Dew.',
    cents: 225,
    tags: [],
    spicy: 0,
    choices: ['Pepsi', 'Diet Pepsi', 'Sierra Mist', 'Dr. Pepper', 'Lemonade', 'Mountain Dew']
  },
  {
    id: 'drink-bottled-water',
    category: 'DRINK',
    name: 'Bottled Water',
    nameKo: '생수',
    description: 'Chilled bottled water.',
    cents: 150,
    tags: [],
    spicy: 0
  },
  {
    id: 'drink-iced-tea',
    category: 'DRINK',
    name: 'Iced Tea',
    nameKo: '아이스티',
    description: 'Sweet or unsweetened.',
    cents: 250,
    tags: [],
    spicy: 0,
    choices: ['Sweet', 'Unsweetened']
  },
  {
    id: 'drink-iced-plum-tea',
    category: 'DRINK',
    name: 'Iced Plum Tea (No Refill)',
    nameKo: '매실차',
    description: 'Chilled Korean plum tea.',
    cents: 275,
    tags: ['popular'],
    spicy: 0
  },
  {
    id: 'drink-hot-tea',
    category: 'DRINK',
    name: 'Hot Tea (No Refill)',
    nameKo: '따뜻한 차',
    description: "Green Tea, Solomon's Seal Tea, Ginseng Tea, Ginger Tea, Citron Tea.",
    cents: 245,
    tags: [],
    spicy: 0,
    choices: ['Green Tea', "Solomon's Seal Tea", 'Ginseng Tea', 'Ginger Tea', 'Citron Tea']
  },
  {
    id: 'drink-coffee',
    category: 'DRINK',
    name: 'Coffee',
    nameKo: '커피',
    description: 'Fresh brewed coffee.',
    cents: 225,
    tags: [],
    spicy: 0
  },
  {
    id: 'drink-domestic-beer',
    category: 'DRINK',
    name: 'Domestic Beer',
    nameKo: '미국 맥주',
    description: 'In-store dine-in only (21+): Coors Light, Bud Light, Miller Lite. $3.25.',
    cents: 325,
    online: false,
    tags: [],
    spicy: 0
  },
  {
    id: 'drink-korean-beer',
    category: 'DRINK',
    name: 'Korean Beer',
    nameKo: '한국 맥주',
    description: 'In-store dine-in only (21+). $3.50.',
    cents: 350,
    online: false,
    tags: [],
    spicy: 0
  },
  {
    id: 'drink-korean-wine',
    category: 'DRINK',
    name: 'Korean Wine',
    nameKo: '한국 전통주',
    description: 'In-store dine-in only (21+). $13.95–$16.95.',
    cents: 1395,
    online: false,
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
