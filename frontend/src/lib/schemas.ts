// Mirrors the API section of backend/models.py. Keep the two in step.
// Each schema checks the JSON when it arrives (lib/api.ts), and its TypeScript type is inferred from it,
// so the shape is written once and a backend change shows up as a clear error instead of a broken screen.
import { z } from 'zod'

export const StanceSchema = z.enum(['supports', 'mixed', 'against'])
export type Stance = z.infer<typeof StanceSchema>

export const AgreementSchema = z.enum(['One doctor', 'Agree', 'Mostly agree', 'Disagree'])
export type Agreement = z.infer<typeof AgreementSchema>

export const ChunkSchema = z.object({
  id: z.number(),
  creator_id: z.string(),
  creator_name: z.string(),
  video_id: z.string(),
  title: z.string(),
  url: z.string(),
  start_sec: z.number(),
  chapter: z.string().nullable(),
  text: z.string(),
  link: z.string(),
})
export type Chunk = z.infer<typeof ChunkSchema>

export const DoctorSchema = z.object({
  creator_id: z.string(),
  stance: StanceSchema,
  summary: z.string(),
  sources: z.array(z.string()),
  quote: z.string().nullable(),
  quote_source: z.string().nullable(),
})
export type Doctor = z.infer<typeof DoctorSchema>

export const OverviewSchema = z.object({
  type: z.literal('overview'),
  overview: z.string(),
  doctors: z.array(DoctorSchema),
})
export type Overview = z.infer<typeof OverviewSchema>

export const MessageSchema = z.object({
  type: z.literal('message'),
  text: z.string(),
  sources: z.array(z.string()),
})
export type Message = z.infer<typeof MessageSchema>

export const AnswerSchema = z.discriminatedUnion('type', [OverviewSchema, MessageSchema])
export type Answer = z.infer<typeof AnswerSchema>

export const TurnSchema = z.object({
  question: z.string(),
  chunk_ids: z.array(z.number()),
  answer: AnswerSchema,
})
export type Turn = z.infer<typeof TurnSchema>

export const StatsSchema = z.object({
  doctors: z.number(),
  of: z.number(),
  clips: z.number(),
  videos: z.number(),
  agreement: AgreementSchema,
})
export type Stats = z.infer<typeof StatsSchema>

export const HitSchema = z.object({
  sid: z.string(),
  distance: z.number(),
  chunk: ChunkSchema,
})
export type Hit = z.infer<typeof HitSchema>

/** One call to the LLM, as backend/llm.py reports it. */
export const LlmCallSchema = z.object({
  model: z.string(),
  ms: z.number(),
  prompt_tokens: z.number().nullable(),
  cached_tokens: z.number().nullable(),
  completion_tokens: z.number().nullable(),
})
export type LlmCall = z.infer<typeof LlmCallSchema>

export const DebugSchema = z.object({
  search_phrase: z.string(),
  doctors: z.array(z.string()),
  hits: z.array(HitSchema),
  llm_calls: z.array(LlmCallSchema),
  problems: z.array(z.string()),
  error: z.string().nullable(),
})
export type Debug = z.infer<typeof DebugSchema>

export const ChatResponseSchema = z.object({
  answer: AnswerSchema,
  sources: z.record(z.string(), ChunkSchema),
  stats: StatsSchema.nullable(),
  debug: DebugSchema,
  turn: TurnSchema.nullable(),
})
export type ChatResponse = z.infer<typeof ChatResponseSchema>

export const VideoSchema = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string(),
  published_at: z.string().nullable(),
  duration_sec: z.number().nullable(),
  thumbnail_url: z.string().nullable(),
})
export type Video = z.infer<typeof VideoSchema>

export const CreatorSchema = z.object({
  id: z.string(),
  name: z.string(),
  videos: z.array(VideoSchema),
})
export type Creator = z.infer<typeof CreatorSchema>

export const LibrarySchema = z.array(CreatorSchema)
