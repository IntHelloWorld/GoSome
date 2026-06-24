'use strict'

const assert = require('check-types').assert
const Operation = require('./index')

class SummaryOperation extends Operation {
  /**
   * @param {object} summaryOperation
   */
  constructor(summaryOperation) {
    super()
    assert.object(summaryOperation, 'SummaryOperation: bad summaryOperation')
    assert.match(
      summaryOperation.action,
      /^(upsert|delete)$/,
      'SummaryOperation: bad action'
    )
    assert.nonEmptyString(
      summaryOperation.paragraphId,
      'SummaryOperation: bad paragraphId'
    )
    this.summaryOperation = { ...summaryOperation }
  }

  static fromRaw(raw) {
    return new SummaryOperation(raw.summaryOperation)
  }

  toRaw() {
    return {
      summaryOperation: { ...this.summaryOperation },
    }
  }

  applyTo(snapshot) {
    snapshot.applySummaryOperation(this.summaryOperation)
  }

  canBeComposedWith(other) {
    return (
      other instanceof SummaryOperation &&
      this.summaryOperation.paragraphId === other.summaryOperation.paragraphId
    )
  }

  compose(other) {
    return other
  }
}

module.exports = SummaryOperation
