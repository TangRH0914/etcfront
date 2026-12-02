export const riskOrder = {
  严重问题: 3,
  一般问题: 2,
  正常: 1,
}

const platePrefixes = ['云A', '云B', '云C', '云D', '云E', '云F', '云G', '云H', '云J', '云K', '云L', '云M', '云N', '云P', '云Q', '云S', '川A', '川G', '川L', '贵A']
const roads = ['昆石高速', '安楚高速', '昆玉高速', '杭瑞高速', '机场高速', '昆楚高速', '玉元高速', '大丽高速', '保龙高速', '蒙文高速']
const issues = ['重复扣费', '投诉升级', '转人工', '余额不足', 'ETC禁用', '车牌不符', '无入口信息', '超时停留', '绿通异常', '轴数不符']

function buildMockRecords(count) {
  return Array.from({ length: count }, (_, index) => {
    const plate = platePrefixes[index % platePrefixes.length]
    const number = String(1000 + index * 17).padStart(4, '0')
    const topic = index % 3 === 0 ? issues[index % issues.length] : roads[index % roads.length]
    const score = 60 + ((index * 7) % 41)
    const risk = score >= 90 ? '正常' : score >= 75 ? '一般问题' : '严重问题'
    const day = String((index % 28) + 1).padStart(2, '0')
    const hour = String(index % 24).padStart(2, '0')
    const minute = String((index * 7) % 60).padStart(2, '0')
    return {
      id: `mock-${index + 1}`,
      name: `${plate}·${number}_${topic}.wav`,
      recordedAt: `2025-11-${day} ${hour}:${minute}`,
      duration: 40 + ((index * 13) % 240),
      score,
      risk,
    }
  })
}

const sourceRecords = [
  { id: 'a3921', name: '云A·D3921_昆石高速.wav', recordedAt: '2025-11-17 21:06', duration: 78, score: 92, risk: '一般问题' },
  { id: 'g49790', name: '川G49790_ETC禁用.wav', recordedAt: '2025-11-18 09:24', duration: 146, score: 87, risk: '一般问题' },
  { id: 'b1108', name: '云B·1108_安楚高速.wav', recordedAt: '2025-11-18 14:41', duration: 64, score: 98, risk: '正常' },
  { id: 'c2206', name: '云C·2206_昆玉高速.wav', recordedAt: '2025-11-16 19:12', duration: 203, score: 76, risk: '严重问题' },
  { id: 'd8812', name: '云D·8812_杭瑞高速.wav', recordedAt: '2025-11-19 08:05', duration: 91, score: 95, risk: '正常' },
  { id: 'e3301', name: '云E·3301_重复扣费.wav', recordedAt: '2025-11-15 22:47', duration: 118, score: 84, risk: '一般问题' },
  { id: 'f5520', name: '云F·5520_投诉升级.wav', recordedAt: '2025-11-19 16:33', duration: 256, score: 68, risk: '严重问题' },
  { id: 'g7743', name: '云G·7743_机场高速.wav', recordedAt: '2025-11-14 11:18', duration: 52, score: 100, risk: '正常' },
  { id: 'h9066', name: '云H·9066_转人工.wav', recordedAt: '2025-11-20 10:02', duration: 173, score: 89, risk: '一般问题' },
  { id: 'j4419', name: '云J·4419_余额不足.wav', recordedAt: '2025-11-13 07:56', duration: 87, score: 81, risk: '严重问题' },
  ...buildMockRecords(90),
]

function parseRecordedAt(value) {
  const [date, time] = value.split(' ')
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  return new Date(year, month - 1, day, hour, minute)
}

function formatRecordedAt(date) {
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function alignRecordsToToday(records) {
  const latest = records.reduce((max, record) => {
    const time = parseRecordedAt(record.recordedAt).getTime()
    return time > max ? time : max
  }, 0)
  const latestDate = new Date(latest)
  const today = new Date()
  const shift = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
    - new Date(latestDate.getFullYear(), latestDate.getMonth(), latestDate.getDate()).getTime()
  return records.map((record) => ({
    ...record,
    recordedAt: formatRecordedAt(new Date(parseRecordedAt(record.recordedAt).getTime() + shift)),
  }))
}

export const inspectionRecords = alignRecordsToToday(sourceRecords).map((record) => ({
  ...record,
  manualReviewRequired: record.score < 80,
}))
