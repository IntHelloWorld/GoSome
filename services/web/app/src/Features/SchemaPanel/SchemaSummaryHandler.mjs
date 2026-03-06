import { SchemaSummary } from '../../models/SchemaSummary.mjs'
import { callbackify } from '@overleaf/promise-utils'
import { ObjectId } from 'mongodb'

async function getSummary(docId, paragraphId) {
  return SchemaSummary.findOne({ docId, paragraphId })
}

async function getSummariesForDoc(docId) {
  return SchemaSummary.find({ docId })
}

async function upsertSummary(projectId, docId, paragraphId, data) {
  return SchemaSummary.findOneAndUpdate(
    { docId, paragraphId },
    {
      $set: {
        ...data,
        projectId: new ObjectId(projectId),
        docId: new ObjectId(docId),
        paragraphId,
      },
    },
    { upsert: true, new: true }
  )
}

async function updateSummary(docId, paragraphId, summary) {
  return SchemaSummary.updateOne(
    {
      docId,
      paragraphId,
    },
    {
      $set: {
        summary,
      },
    }
  )
}

async function deleteSummary(docId, paragraphId) {
  await SchemaSummary.deleteOne({
    docId,
    paragraphId,
  })
}

async function deleteVirtualSummaries(docId) {
  await SchemaSummary.deleteMany({
    docId,
    isVirtual: true,
  })
}

export default {
  getSummary: callbackify(getSummary),
  getSummariesForDoc: callbackify(getSummariesForDoc),
  upsertSummary: callbackify(upsertSummary),
  updateSummary: callbackify(updateSummary),
  deleteSummary: callbackify(deleteSummary),
  deleteVirtualSummaries: callbackify(deleteVirtualSummaries),
  promises: {
    getSummary,
    getSummariesForDoc,
    upsertSummary,
    updateSummary,
    deleteSummary,
    deleteVirtualSummaries,
  },
}
