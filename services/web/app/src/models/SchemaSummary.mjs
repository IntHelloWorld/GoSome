import mongoose from '../infrastructure/Mongoose.mjs'
const { Schema } = mongoose

const SchemaSummarySchema = new Schema(
  {
    docId: { type: Schema.Types.ObjectId, ref: 'Doc', required: true, index: true },
    paragraphId: { type: String, required: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    from: { type: Number, required: true },
    to: { type: Number, required: true },
    summary: { type: String, default: '' },
    sectionTitle: { type: String },
    sectionLevel: { type: Number },
    isVirtual: { type: Boolean, default: false },
    insertAfter: { type: String },
    insertPosition: { type: Number },
    position: { type: String, enum: ['above', 'below'] },
    anchorParagraphId: { type: String },
    status: {
      type: String,
      enum: ['pending', 'generating', 'completed', 'error'],
      default: 'pending',
    },
    language: { type: String, default: 'en' },
    syncStatus: { type: String, enum: ['empty', 'unsynced', 'synced', 'edited', 'generating', 'error'], default: 'empty' },
    paragraphHash: { type: String },
    lastSyncAt: { type: Date },
    syncStatusOverride: { type: String, enum: ['synced', 'summary_unsynced', 'text_unsynced', null], default: null },
  },
  { timestamps: true }
)

SchemaSummarySchema.index({ docId: 1, paragraphId: 1 }, { unique: true })

export const SchemaSummary = mongoose.model('SchemaSummary', SchemaSummarySchema)
