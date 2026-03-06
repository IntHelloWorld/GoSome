import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react'
import OLButton from '@/shared/components/ol/ol-button'

interface SchemaPanelVirtualEntryProps {
    virtualId: string
    initialSummary?: string
    isGenerating: boolean
    hasError: boolean
    streamingText?: string
    /** The anchor entry DOM element ref — used to calculate position */
    anchorEntryRef?: React.RefObject<HTMLDivElement | null>
    /** Whether this virtual entry is above or below the anchor */
    position: 'above' | 'below'
    /** Sort order in the position system, used for data-pos */
    sortOrder: number
    /** Pre-calculated initial top position for flicker-free first render */
    initialTop?: number
    onGenerate: (virtualId: string, summary: string) => void
    onDelete: (virtualId: string) => void
    onCancel: (virtualId: string) => void
    onSave: (virtualId: string, summary: string) => void
}

const GAP_BETWEEN_ENTRIES = 8

export const SchemaPanelVirtualEntry: React.FC<SchemaPanelVirtualEntryProps> = ({
    virtualId,
    initialSummary = '',
    isGenerating,
    hasError,
    streamingText,
    anchorEntryRef,
    position,
    sortOrder,
    initialTop,
    onGenerate,
    onDelete,
    onCancel,
    onSave,
}) => {
    const [summaryText, setSummaryText] = useState(initialSummary)
    const inputRef = useRef<HTMLTextAreaElement>(null)
    const lastSavedRef = useRef(initialSummary)
    const entryRef = useRef<HTMLDivElement>(null)
    // Use pre-calculated initialTop to avoid first-frame flicker
    const [top, setTop] = useState<number>(initialTop ?? 0)

    // Debounced save: auto-persist text changes after 500ms of inactivity
    const debouncedSaveRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const debouncedSave = useCallback((text: string) => {
        if (debouncedSaveRef.current) clearTimeout(debouncedSaveRef.current)
        debouncedSaveRef.current = setTimeout(() => {
            if (text !== lastSavedRef.current) {
                lastSavedRef.current = text
                onSave(virtualId, text)
            }
        }, 500)
    }, [virtualId, onSave])

    // Flush pending save on unmount
    useEffect(() => {
        return () => {
            if (debouncedSaveRef.current) {
                clearTimeout(debouncedSaveRef.current)
                // Save immediately on unmount if text changed
                // We can't call onSave here safely, but the blur handler should cover this
            }
        }
    }, [])

    // Calculate position based on anchor entry
    const updatePosition = useCallback(() => {
        if (!anchorEntryRef?.current || !entryRef.current) return

        const anchorEl = anchorEntryRef.current
        const anchorTop = parseFloat(anchorEl.dataset.top || '0')
        const anchorHeight = anchorEl.offsetHeight
        const selfHeight = entryRef.current.offsetHeight

        let newTop: number
        if (position === 'above') {
            newTop = anchorTop - selfHeight - GAP_BETWEEN_ENTRIES
            if (newTop < 0) newTop = 0
        } else {
            newTop = anchorTop + anchorHeight + GAP_BETWEEN_ENTRIES
        }

        setTop(newTop)
    }, [anchorEntryRef, position])

    // Use useLayoutEffect to calculate position before browser paint (方案 B)
    useLayoutEffect(() => {
        updatePosition()
    }, [updatePosition])

    // Observe anchor element style changes for ongoing position updates
    useEffect(() => {
        const anchorEl = anchorEntryRef?.current
        if (!anchorEl) return

        const observer = new MutationObserver(() => {
            updatePosition()
        })
        observer.observe(anchorEl, { attributes: true, attributeFilter: ['style'] })

        return () => observer.disconnect()
    }, [anchorEntryRef, updatePosition])

    // Recalculate when own height changes (e.g. textarea resize)
    useEffect(() => {
        const el = entryRef.current
        if (!el) return

        const resizeObserver = new ResizeObserver(() => {
            updatePosition()
        })
        resizeObserver.observe(el)
        return () => resizeObserver.disconnect()
    }, [updatePosition])

    useEffect(() => {
        if (inputRef.current && !isGenerating) {
            inputRef.current.focus()
        }
    }, [isGenerating])

    const handleGenerate = () => {
        const text = summaryText.trim()
        if (!text) return
        onGenerate(virtualId, text)
    }

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault()
            handleGenerate()
        }
    }

    const handleBlur = () => {
        // Cancel pending debounce and save immediately
        if (debouncedSaveRef.current) clearTimeout(debouncedSaveRef.current)
        const text = summaryText.trim()
        if (text !== lastSavedRef.current) {
            lastSavedRef.current = text
            onSave(virtualId, text)
        }
    }

    const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        const newText = e.target.value
        setSummaryText(newText)
        debouncedSave(newText.trim())
    }

    return (
        <div
            ref={entryRef}
            className="schema-panel-virtual-entry"
            data-pos={sortOrder}
            style={{
                position: 'absolute',
                top: `${top}px`,
                left: 0,
                right: 0,
            }}
        >
            <div className="schema-panel-virtual-entry__header">
                <span className="schema-panel-virtual-entry__badge">New</span>
                <button
                    className="schema-panel-virtual-entry__close"
                    onClick={() => isGenerating ? onCancel(virtualId) : onDelete(virtualId)}
                    title={isGenerating ? '取消生成' : '删除'}
                >
                    ×
                </button>
            </div>

            {isGenerating ? (
                <div className="schema-panel-virtual-entry__generating">
                    <div className="schema-panel-summary__spinner" />
                    <span className="schema-panel-virtual-entry__status-text">
                        {streamingText ? 'Generating...' : 'Starting...'}
                    </span>
                </div>
            ) : hasError ? (
                <div className="schema-panel-virtual-entry__error">
                    <span className="material-symbols" style={{ color: '#e74c3c', fontSize: '16px' }}>error</span>
                    <span>Generation failed</span>
                    <OLButton variant="danger-ghost" size="sm" onClick={handleGenerate}>
                        Retry
                    </OLButton>
                </div>
            ) : (
                <>
                    <textarea
                        ref={inputRef}
                        className="schema-panel-virtual-entry__input"
                        placeholder="输入摘要，AI 将据此生成段落..."
                        value={summaryText}
                        onChange={handleChange}
                        onKeyDown={handleKeyDown}
                        onBlur={handleBlur}
                        rows={3}
                    />
                    <div className="schema-panel-virtual-entry__actions">
                        <OLButton
                            variant="primary"
                            size="sm"
                            onClick={handleGenerate}
                            disabled={!summaryText.trim()}
                        >
                            Generate
                        </OLButton>
                        <OLButton
                            variant="secondary"
                            size="sm"
                            onClick={() => onDelete(virtualId)}
                        >
                            Delete
                        </OLButton>
                    </div>
                </>
            )}
        </div>
    )
}
