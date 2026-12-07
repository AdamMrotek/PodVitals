// Mirrors backend/models.py (the API section). Keep the two in step.

export type Stance = 'supports' | 'mixed' | 'against'
export type Agreement = 'One doctor' | 'Agree' | 'Mostly agree' | 'Disagree'

export interface Chunk {
  id: number
  creator_id: string
  creator_name: string
  video_id: string
  title: string
  url: string
  start_sec: number
  chapter: string | null
  text: string
  link: string
}

export interface Doctor {
  creator_id: string
  stance: Stance
  summary: string
  sources: string[]
  quote: string | null
  quote_source: string | null
}

export interface Overview {
  type: 'overview'
  overview: string
  doctors: Doctor[]
}

export interface Message {
  type: 'message'
  text: string
  sources: string[]
}

export type Answer = Overview | Message

export interface Turn {
  question: string
  chunk_ids: number[]
  answer: Answer
}

export interface Stats {
  doctors: number
  of: number
  clips: number
  videos: number
  agreement: Agreement
}

export interface Hit {
  sid: string
  distance: number
  chunk: Chunk
}

export interface Debug {
  search_phrase: string
  doctors: string[]
  hits: Hit[]
  llm_calls: Record<string, unknown>[]
  problems: string[]
  error: string | null
}

export interface ChatResponse {
  answer: Answer
  sources: Record<string, Chunk>
  stats: Stats | null
  debug: Debug
  turn: Turn | null
}

export interface Video {
  id: string
  title: string
  url: string
  published_at: string | null
  duration_sec: number | null
  thumbnail_url: string | null
}

export interface Creator {
  id: string
  name: string
  videos: Video[]
}
