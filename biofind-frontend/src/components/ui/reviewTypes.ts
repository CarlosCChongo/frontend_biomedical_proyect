export interface ReviewField {
  label: string
  status: string
  tone: 'info' | 'warning' | 'neutral' | 'positive'
  value?: string
  details?: readonly string[]
  alternatives?: readonly string[]
}

export interface ReviewSection {
  title?: string
  fields: readonly ReviewField[]
  groups?: readonly { title: string; fields: readonly ReviewField[] }[]
}
