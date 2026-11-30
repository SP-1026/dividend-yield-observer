export type Market = 'A股' | '港股'

export interface IndexDefinition {
  code: string
  name: string
  shortName: string
  market: Market
  tags: string[]
}

export const INDEX_DEFINITIONS: IndexDefinition[] = [
  { code: '000015', name: '上证红利指数', shortName: '红利指数', market: 'A股', tags: ['经典红利'] },
  { code: '000151', name: '上证国有企业红利指数', shortName: '上国红利', market: 'A股', tags: ['央企国企'] },
  { code: '000821', name: '沪深300红利指数', shortName: '300红利', market: 'A股', tags: ['经典红利'] },
  { code: '000825', name: '中证中央企业红利指数', shortName: '央企红利', market: 'A股', tags: ['央企国企'] },
  { code: '000922', name: '中证红利指数', shortName: '中证红利', market: 'A股', tags: ['经典红利'] },
  { code: '930740', name: '沪深300红利低波动指数', shortName: '300红利低波', market: 'A股', tags: ['低波'] },
  { code: '930955', name: '中证红利低波动100指数', shortName: '红利低波100', market: 'A股', tags: ['低波'] },
  { code: 'H11140', name: '中证香港红利指数', shortName: '香港红利', market: '港股', tags: ['经典红利'] },
  { code: 'H30269', name: '中证红利低波动指数', shortName: '红利低波', market: 'A股', tags: ['低波'] },
  { code: '931132', name: '中证诚通央企红利指数', shortName: '诚通央企红利', market: 'A股', tags: ['央企国企'] },
  { code: '931233', name: '中证港股通央企红利指数', shortName: '港股通央企红利', market: '港股', tags: ['央企国企'] },
  { code: '931722', name: '中证国新港股通央企红利指数', shortName: '国新港股通央企红利', market: '港股', tags: ['央企国企'] },
  { code: '932315', name: '中证全指红利质量指数', shortName: '中证红利质量', market: 'A股', tags: ['质量'] },
  { code: '932422', name: '中证A500红利低波动指数', shortName: 'A500红利低波', market: 'A股', tags: ['低波'] },
  { code: 'H30270', name: '中证红利价值指数', shortName: '红利价值', market: 'A股', tags: ['价值'] },
  { code: 'H50040', name: '上证红利低波动指数', shortName: '上红低波', market: 'A股', tags: ['低波'] },
  { code: '930914', name: '中证港股通高股息投资指数', shortName: '港股通高股息', market: '港股', tags: ['高股息'] },
  { code: '932039', name: '中证国新央企股东回报指数', shortName: '央企股东回报', market: 'A股', tags: ['央企国企'] },
  { code: '930839', name: '中证港股通高股息精选指数', shortName: '港股通高息精选', market: '港股', tags: ['高股息'] },
  { code: '932305', name: '中证智选高股息策略指数', shortName: '智选高股息', market: 'A股', tags: ['高股息'] },
  { code: 'H30366', name: '中证高股息策略指数', shortName: '高息策略', market: 'A股', tags: ['高股息'] },
]

export const INDEX_BY_CODE = new Map(INDEX_DEFINITIONS.map((item) => [item.code, item]))
