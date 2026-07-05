import mongoose from '../infrastructure/Mongoose.mjs'
const { Schema } = mongoose

const SchemaSummarySchema = new Schema(
  {
    docId: { type: Schema.Types.ObjectId, ref: 'Doc', required: true, index: true },
    paragraphId: { type: String, required: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    summary: { type: String, default: '' },
    syncStatus: {
      type: String,
      enum: ['empty', 'summary_stale', 'source_stale', 'synced'],
      default: 'empty',
    },
    summaryVersion: { type: Number, default: 1 },
  }
)

SchemaSummarySchema.index({ docId: 1, paragraphId: 1 }, { unique: true })

export const SchemaSummary = mongoose.model('SchemaSummary', SchemaSummarySchema)
