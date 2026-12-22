/**
 * Builds src/data/openings.json from the CC0 dataset github.com/lichess-org/chess-openings.
 * Usage: node scripts/build-openings.mjs <folder with a.tsv … e.tsv>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Chess } from 'chess.js';
import { hash8, positionKey } from '../src/lib/hash.ts';

const FAMILY_AR = {
  'Sicilian Defense': 'الدفاع الصقلي', 'Ruy Lopez': 'الافتتاح الإسباني', 'French Defense': 'الدفاع الفرنسي',
  "Queen's Gambit Declined": 'جامبيت الوزير المرفوض', 'Italian Game': 'الافتتاح الإيطالي', 'English Opening': 'الافتتاح الإنجليزي',
  "King's Gambit Accepted": 'جامبيت الملك المقبول', "King's Indian Defense": 'الدفاع الهندي الملكي', 'Caro-Kann Defense': 'دفاع كارو-كان',
  'Nimzo-Indian Defense': 'دفاع نيمزو الهندي', "Queen's Pawn Game": 'افتتاح بيدق الوزير', 'Semi-Slav Defense': 'الدفاع شبه السلافي',
  'Dutch Defense': 'الدفاع الهولندي', 'Benoni Defense': 'دفاع بينوني', "Queen's Gambit Accepted": 'جامبيت الوزير المقبول',
  'Grünfeld Defense': 'دفاع جرونفلد', "Queen's Indian Defense": 'الدفاع الهندي الوزيري', 'Alekhine Defense': 'دفاع أليخين',
  'Scotch Game': 'الافتتاح الاسكتلندي', "King's Gambit Declined": 'جامبيت الملك المرفوض', 'Indian Defense': 'الدفاع الهندي',
  'Slav Defense': 'الدفاع السلافي', "Petrov's Defense": 'الدفاع الروسي', 'Four Knights Game': 'افتتاح الأحصنة الأربعة',
  'Zukertort Opening': 'افتتاح زوكرتورت', 'Scandinavian Defense': 'الدفاع الإسكندنافي', 'Philidor Defense': 'دفاع فيليدور',
  'Réti Opening': 'افتتاح ريتي', 'Nimzowitsch Defense': 'دفاع نيمزوفيتش', 'Vienna Game': 'افتتاح فيينا', "Bishop's Opening": 'افتتاح الفيل',
  'Modern Defense': 'الدفاع الحديث', "King's Pawn Game": 'افتتاح بيدق الملك', 'Van Geet Opening': 'افتتاح فان جيت', 'Catalan Opening': 'الافتتاح الكتالوني',
  'Pirc Defense': 'دفاع بيرتس', 'Bird Opening': 'افتتاح بيرد', 'Tarrasch Defense': 'دفاع تاراش', 'Polish Opening': 'الافتتاح البولندي',
  'Neo-Grünfeld Defense': 'دفاع جرونفلد الجديد', 'Blackmar-Diemer Gambit Accepted': 'جامبيت بلاكمار المقبول', 'Blackmar-Diemer Gambit': 'جامبيت بلاكمار',
  'Blackmar-Diemer Gambit Declined': 'جامبيت بلاكمار المرفوض', 'Bogo-Indian Defense': 'دفاع بوجو الهندي', "King's Indian Attack": 'الهجوم الهندي الملكي',
  'Hungarian Opening': 'الافتتاح المجري', 'Grob Opening': 'افتتاح جروب', 'Nimzo-Larsen Attack': 'هجوم نيمزو-لارسن', 'Center Game': 'افتتاح المركز',
  'Latvian Gambit': 'الجامبيت اللاتفي', 'Latvian Gambit Accepted': 'الجامبيت اللاتفي المقبول', 'Ponziani Opening': 'افتتاح بونزياني',
  'Vienna Gambit, with Max Lange Defense': 'جامبيت فيينا', 'Old Indian Defense': 'الدفاع الهندي القديم', 'Rat Defense': 'الدفاع المرن',
  'Trompowsky Attack': 'هجوم ترومبوفسكي', 'Benko Gambit': 'جامبيت بنكو', 'Benko Gambit Accepted': 'جامبيت بنكو المقبول',
  'Benko Gambit Declined': 'جامبيت بنكو المرفوض', 'Englund Gambit': 'جامبيت إنجلوند', 'Englund Gambit Declined': 'جامبيت إنجلوند المرفوض',
  'Richter-Veresov Attack': 'هجوم فيريسوف', 'Owen Defense': 'دفاع أوين', 'English Defense': 'الدفاع الإنجليزي', 'Torre Attack': 'هجوم توري',
  'Three Knights Opening': 'افتتاح الأحصنة الثلاثة', 'Lion Defense': 'دفاع الأسد', 'Danish Gambit': 'الجامبيت الدنماركي',
  'Danish Gambit Accepted': 'الجامبيت الدنماركي المقبول', 'London System': 'نظام لندن', 'London System, with Be2': 'نظام لندن', 'London System, with Bd3': 'نظام لندن',
  'Elephant Gambit': 'جامبيت الفيل', 'Rapport-Jobava System': 'نظام جوبافا لندن', "King's Pawn Opening": 'افتتاح بيدق الملك',
  "King's Knight Opening": 'افتتاح حصان الملك', 'Colle System': 'نظام كولي', "Queen's Gambit": 'جامبيت الوزير', "King's Gambit": 'جامبيت الملك',
  "Queen's Indian Defense, with e3": 'الدفاع الهندي الوزيري', 'Horwitz Defense': 'دفاع هورويتس', 'Hippopotamus Defense': 'دفاع فرس النهر',
  'St. George Defense': 'دفاع سان جورج', 'Mieses Opening': 'افتتاح ميسيس', "Anderssen's Opening": 'افتتاح أندرسن', "Van't Kruijs Opening": 'افتتاح فانت كرويس',
  'Polish Defense': 'الدفاع البولندي', 'East Indian Defense': 'الدفاع الهندي الشرقي', 'Semi-Slav Defense Accepted': 'الدفاع شبه السلافي المقبول',
  'Portuguese Opening': 'الافتتاح البرتغالي', 'Center Game Accepted': 'افتتاح المركز المقبول', 'Bongcloud Attack': 'هجوم الملك المبكر',
};

const dir = process.argv[2];
if (!dir) throw new Error('Pass the folder that holds a.tsv … e.tsv');

const rows = ['a', 'b', 'c', 'd', 'e']
  .flatMap((f) => readFileSync(join(dir, `${f}.tsv`), 'utf8').trim().split('\n').slice(1))
  .map((line) => {
    const [eco, name, pgn] = line.split('\t');
    return { eco, name, sans: pgn.replace(/\d+\.+\s*/g, '').trim().split(/\s+/) };
  })
  .sort((a, b) => a.sans.length - b.sans.length);

const names = [];
const exact = new Map();
for (const row of rows) {
  const chess = new Chess();
  for (const san of row.sans) chess.move(san);
  const key = positionKey(chess.fen());
  if (exact.has(key)) continue;
  const [family, ...rest] = row.name.split(': ');
  names.push([row.eco, FAMILY_AR[family] ?? '', family, rest.join(': ')].join('|'));
  exact.set(key, names.length - 1);
}

const positions = new Map();
for (const row of rows) {
  const chess = new Chess();
  let current = -1;
  for (const san of row.sans) {
    chess.move(san);
    const key = positionKey(chess.fen());
    if (exact.has(key)) current = exact.get(key);
    if (current >= 0 && (exact.has(key) || !positions.has(key))) positions.set(key, current);
  }
}

const packed = [...positions].map(([key, index]) => hash8(key) + index.toString(36).padStart(3, '0')).join('');
writeFileSync(new URL('../src/data/openings.json', import.meta.url), JSON.stringify({ names, packed }));
console.log(`${names.length} names, ${positions.size} positions, ${(packed.length / 1024).toFixed(0)} KB packed`);
