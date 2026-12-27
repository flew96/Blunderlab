import type { Fact } from '../chess/explain.ts'
import type { ImportProblem } from '../chess/pgn.ts'
import type { Problem } from '../chess/position.ts'
import { formatScore } from '../chess/score.ts'
import type { Category, Phase } from '../chess/types.ts'
import { translateOpening } from './openings-ru.ts'

const ACC: Record<string, string> = { p: 'пешку', n: 'коня', b: 'слона', r: 'ладью', q: 'ферзя', k: 'короля' }
const NOM: Record<string, string> = { p: 'Пешка', n: 'Конь', b: 'Слон', r: 'Ладья', q: 'Ферзь', k: 'Король' }
const GEN: Record<string, string> = { p: 'пешки', n: 'коня', b: 'слона', r: 'ладьи', q: 'ферзя', k: 'короля' }

function plural(n: number, one: string, few: string, many: string): string {
  const d = n % 10
  const h = n % 100
  if (d === 1 && h !== 11) return one
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return few
  return many
}

const mateIn = (n: number) => `мат в ${n} ${plural(n, 'ход', 'хода', 'ходов')}`

function gained(gain: number): string {
  if (gain >= 8) return 'ферзя'
  if (gain >= 5) return 'ладью'
  if (gain >= 3) return 'фигуру'
  return gain === 2 ? 'две пешки или качество' : 'пешку'
}

const categories: Record<Category, string> = {
  brilliant: 'Блестящий ход',
  great: 'Сильный ход',
  best: 'Лучший ход',
  excellent: 'Отличный ход',
  good: 'Хороший ход',
  book: 'Теория',
  forced: 'Единственный ход',
  inaccuracy: 'Неточность',
  mistake: 'Ошибка',
  miss: 'Упущенный шанс',
  blunder: 'Зевок',
}

const phases: Record<Phase, string> = { opening: 'Дебют', middlegame: 'Миттельшпиль', endgame: 'Эндшпиль' }

const importErrors: Record<ImportProblem, (detail: string) => string> = {
  badMove: (move) => `Ход «${move}» невозможен в этой позиции. Проверьте запись партии.`,
  badPgn: () => 'Не получилось прочитать PGN. Нужны ходы вида «1. e4 e5 2. Nf3 Nc6».',
  variant: (name) => `Вариант «${name}» не поддерживается, только классические шахматы.`,
  noMoves: () => 'В этой записи нет ходов.',
  notFound: (name) => `Игрок ${name} не найден. Проверьте ник.`,
  noGames: () => 'У этого игрока нет партий в классические шахматы.',
  tooMany: () => 'Сайт просит подождать: слишком много запросов. Попробуйте через минуту.',
  network: (site) => `${site} не отвечает. Проверьте интернет и попробуйте ещё раз.`,
  chesscomLink: () =>
    'Chess.com не отдаёт партии по ссылке. Найдите партию по нику или скопируйте её PGN через «Поделиться».',
  badImage: () => 'Не получилось открыть картинку. Подойдут PNG, JPG и WebP.',
}

const problems: Record<Problem, string> = {
  noWhiteKing: 'Нет белого короля',
  noBlackKing: 'Нет чёрного короля',
  extraKing: 'Два короля одного цвета',
  whitePawns: 'Больше восьми белых пешек',
  blackPawns: 'Больше восьми чёрных пешек',
  pawnRank: 'Пешка стоит на первой или последней горизонтали',
  whitePieces: 'Больше шестнадцати белых фигур',
  blackPieces: 'Больше шестнадцати чёрных фигур',
  waitingInCheck: 'Под шахом сторона, которая только что ходила. Проверьте, чей сейчас ход',
}

function fact(f: Fact): string {
  switch (f.k) {
    case 'checkmate':
      return 'Мат. Партия окончена.'
    case 'sacrifice': {
      const what = `Жертва ${GEN[f.piece]} на ${f.square}`
      if (f.mate) return `${what} ведёт к форсированному мату: ${mateIn(f.mate)}.`
      return f.winning ? `${what} работает, позиция выигрышная.` : `${what} работает, игра остаётся в равновесии.`
    }
    case 'only':
      return f.second
        ? `Только этот ход держит оценку ${formatScore(f.score)}. Следующий по силе, ${f.second.san}, даёт ${formatScore(f.second.score)}.`
        : 'Только этот ход держит оценку.'
    case 'top':
      return 'Движок сыграл бы так же.'
    case 'near':
      return `Почти не уступает ${f.san}, первому выбору движка.`
    case 'fine':
      return `Нормальный ход, но ${f.san} чуть точнее.`
    case 'theory':
      return 'Ход из дебютной теории.'
    case 'forced':
      return 'Других возможных ходов нет.'
    case 'swing':
      return `Оценка была ${formatScore(f.from)}, стала ${formatScore(f.to)}.`
    case 'getsMated':
      return f.n === 1
        ? `Соперник ставит мат следующим ходом: ${f.san}.`
        : `Соперник получает ${mateIn(f.n)}, начиная с ${f.san}.`
    case 'hangs':
      return `${NOM[f.piece]} на ${f.square} без защиты, соперник забирает ${f.piece === 'p' || f.piece === 'r' ? 'её' : 'его'} ходом ${f.san}.`
    case 'losesAt':
      return `После ${f.san} соперник выигрывает материал на ${f.square}.`
    case 'fork':
      return `${f.san} нападает сразу на ${ACC[f.a]} и ${f.a === f.b ? `ещё одну такую же фигуру` : ACC[f.b]}.`
    case 'losesMaterial':
      return `После ${f.san} соперник за несколько ходов выигрывает ${gained(f.gain)}.`
    case 'missedMate':
      return f.n === 1 ? `Был мат в один ход: ${f.san}.` : `Был ${mateIn(f.n)}, начиная с ${f.san}.`
    case 'missedCapture':
      return `Сильнее ${f.san}, этот ход выигрывает ${ACC[f.piece]}.`
    case 'missedFork':
      return f.a === f.b ? `Сильнее ${f.san} с двойным ударом.` : `Сильнее ${f.san} с ударом сразу на ${ACC[f.a]} и ${ACC[f.b]}.`
    case 'missedMaterial':
      return `Сильнее ${f.san}, дальше ход выигрывает ${gained(f.gain)}.`
    case 'stronger':
      return `Сильнее ${f.san}.`
  }
}

export const ru = {
  locale: 'ru',
  title: 'Blunderlab: бесплатный разбор шахматных партий',
  nav: { new: 'Новый разбор', language: 'Язык', toLight: 'Светлая тема', toDark: 'Тёмная тема' },
  home: {
    title: 'Разобрать партию',
    saved: 'Мои партии',
    remove: 'Удалить разбор',
    unfinished: 'не закончен',
  },
  source: {
    label: 'Откуда взять партию',
    site: 'Сайт',
    image: 'Скриншот доски',
    orDrop: 'или перетащите файл',
    username: (site: string) => `Ник на ${site}`,
    show: 'Показать партии',
    loading: 'Загружаю…',
    more: 'Показать ещё',
    paste: 'PGN, FEN или ссылка на партию Lichess',
    placeholder: '1. e4 e5 2. Nf3 Nc6 3. Bb5 …',
    analyze: 'Разобрать',
    openFile: 'Открыть файл',
    several: (n: number) => `В файле ${n} ${plural(n, 'партия', 'партии', 'партий')}. Какую разобрать?`,
    setUp: 'Расставить фигуры вручную',
    recognizing: 'Распознаю позицию…',
    loadingModel: 'Загружаю нейросеть, это нужно один раз…',
    win: 'победа',
    loss: 'поражение',
    draw: 'ничья',
  },
  speed: { bullet: 'пуля', blitz: 'блиц', rapid: 'рапид', classical: 'классика', daily: 'по переписке' } as Record<string, string>,
  side: { w: 'Белые', b: 'Чёрные' },
  review: {
    progress: (done: number, total: number) => `Проверено позиций: ${done} из ${total}`,
    cancel: 'Остановить',
    failed: 'Движок не запустился. Обновите страницу или попробуйте другой браузер.',
    retry: 'Повторить',
    report: 'Отчёт',
    moves: 'Ходы',
    practice: 'Работа над ошибками',
    accuracy: 'Точность',
    fix: 'Разобрать ошибки',
    look: 'Смотреть ходы',
    deeper: 'Проверить глубже',
    byPhase: 'Точность по стадиям',
    opening: 'Дебют',
    bookUntil: (move: string) => `по теории до ${move}`,
    start: 'Начальная позиция',
    better: 'Лучше было',
    showLine: 'Показать на доске',
    engine: 'Движок',
    depth: (n: number) => `глубина ${n}`,
    thinking: 'считаю…',
    instead: (move: string) => `вместо ${move}`,
    removeLine: 'Удалить вариант',
    engineOff: 'Включите движок, чтобы проверить этот ход',
    meanwhile: 'Ходы можно смотреть и делать уже сейчас',
    back: 'Вернуться к партии',
    tryMove: 'Перетащите фигуру или нажмите на неё, чтобы проверить свой ход',
    copyPgn: 'Скопировать PGN',
    copied: 'Скопировано',
    chart: 'График оценки по ходам',
    time: 'Время на ход',
    seconds: (n: number) => (n < 60 ? `${n < 10 ? n.toFixed(1) : Math.round(n)} с` : `${Math.floor(n / 60)} мин ${Math.round(n % 60)} с`),
    showMoves: (label: string) => `Показать ходы: ${label}`,
    gameNotFound: 'Этот разбор не найден в браузере. Возможно, он был удалён.',
    goHome: 'Разобрать новую партию',
  },
  controls: {
    first: 'В начало',
    prev: 'Предыдущий ход',
    next: 'Следующий ход',
    last: 'В конец',
    flip: 'Перевернуть доску',
    prevError: 'Предыдущая ошибка',
    nextError: 'Следующая ошибка',
  },
  practice: {
    task: (played: string) => `В партии было ${played}. Найдите ход сильнее.`,
    counter: (i: number, n: number) => `Позиция ${i} из ${n}`,
    checking: 'Проверяю ход…',
    right: (san: string) => `${san}: верно, это лучший ход`,
    close: (san: string, best: string) => `${san} тоже подходит. Движок предпочитает ${best}.`,
    wrong: (san: string) => `${san} не решает проблему. Попробуйте ещё раз.`,
    shown: (best: string) => `Лучший ход: ${best}`,
    hint: 'Подсказка',
    hinted: (piece: string) => `Ходит ${NOM[piece].toLowerCase()}`,
    show: 'Показать ход',
    next: 'Следующая позиция',
    again: 'Начать сначала',
    none: 'Ошибок у этой стороны нет',
    done: (solved: number, n: number) => `Готово. Решено без подсказки: ${solved} из ${n}.`,
  },
  editor: {
    title: 'Расстановка',
    fromImage: 'Проверьте позицию',
    hint: 'Перетащите фигуру на доску или выберите её и нажмите на клетку. Чтобы убрать фигуру, утащите её за край.',
    erase: 'Убрать фигуру',
    turn: 'Чей ход',
    bottom: 'Внизу',
    analyze: 'Анализировать позицию',
    reset: 'Как на картинке',
    clear: 'Очистить',
    initial: 'Начальная позиция',
    original: 'Ваш скриншот',
    noGrid: 'Границы доски не нашлись, поэтому за доску принята вся картинка. Лучше обрезать скриншот по доске.',
    doubtful: (squares: string) => `Нейросеть не уверена в клетках: ${squares}. Они отмечены красным.`,
  },
  position: {
    title: 'Анализ позиции',
    edit: 'Изменить расстановку',
    copyFen: 'Скопировать FEN',
    downloadPgn: 'Скачать PGN',
    openLichess: 'Открыть на Lichess',
    openChesscom: 'Открыть на Chess.com',
    over: { checkmate: 'Мат', stalemate: 'Пат, ничья', draw: 'Ничья' },
    badFen: 'Эта позиция невозможна',
  },
  board: { promote: 'Во что превратить пешку', white: 'белые снизу', black: 'чёрные снизу' },
  piece: (code: string) => NOM[code],
  footer: 'Всё считается в вашем браузере. Движок Stockfish.js 19 (GPLv3), фигуры Colin M.L. Burnett (GPLv2+), дебюты Lichess (CC0).',
  sourceCode: 'Исходный код',
  categories,
  phases,
  problems,
  importError: (code: ImportProblem, detail: string) => importErrors[code](detail),
  fact,
  opening: translateOpening,
}

export type Messages = typeof ru
