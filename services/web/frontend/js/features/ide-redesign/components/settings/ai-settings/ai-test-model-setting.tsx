import React, { useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useAiConfig } from '@/features/schema-panel/hooks/use-ai-config'
import OLButton from '@/shared/components/ol/ol-button'
import MaterialIcon from '@/shared/components/material-icon'

export default function AiTestModelSetting() {
    const { t } = useTranslation()
    const { apiKey, model, baseUrl } = useAiConfig()

    const [testing, setTesting] = useState(false)
    const [testResult, setTestResult] = useState<{
        success: boolean
        message: string
    } | null>(null)

    const testModel = useCallback(async () => {
        // Read latest values directly from localStorage to avoid stale state
        const currentApiKey = localStorage.getItem('schema-panel-ai-api-key')
        const currentModel = localStorage.getItem('schema-panel-ai-model') || 'gpt-4o-mini'
        const currentBaseUrl = localStorage.getItem('schema-panel-ai-base-url') || 'https://api.openai.com/v1'

        if (!currentApiKey || !currentModel) {
            setTestResult({
                success: false,
                message: t('ai_test_model_no_config'),
            })
            return
        }

        setTesting(true)
        setTestResult(null)

        const startTime = Date.now()
        const controller = new AbortController()
        const timeoutId = setTimeout(() => controller.abort(), 5000)

        try {
            const url = currentBaseUrl.replace(/\/+$/, '')

            const response = await fetch(`${url}/chat/completions`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${currentApiKey}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    model: currentModel,
                    messages: [{ role: 'user', content: 'Hi' }],
                    max_tokens: 1,
                }),
                signal: controller.signal,
            })

            clearTimeout(timeoutId)
            const elapsed = Date.now() - startTime

            if (response.ok) {
                setTestResult({
                    success: true,
                    message: t('ai_test_model_success', {
                        model: currentModel,
                        time: elapsed.toString(),
                    }),
                })
            } else {
                const errorData = await response.json().catch(() => ({}))
                setTestResult({
                    success: false,
                    message:
                        errorData.error?.message ||
                        t('ai_test_model_failed_status', {
                            status: response.status.toString(),
                        }),
                })
            }
        } catch (error) {
            clearTimeout(timeoutId)
            setTestResult({
                success: false,
                message:
                    error instanceof Error
                        ? t('ai_test_model_failed_error', { error: error.message })
                        : t('ai_test_model_failed_unknown'),
            })
        } finally {
            setTesting(false)
        }
    }, [t])

    return (
        <div className="ai-test-model-setting">
            <div className="ai-test-model-setting__header">
                <div className="ai-test-model-setting__info">
                    <span className="ide-setting-title">
                        {t('ai_test_model')}
                    </span>
                    <span className="ide-setting-description">
                        {t('ai_test_model_description')}
                    </span>
                </div>
                <div className="ai-test-model-setting__actions">
                    <OLButton
                        variant="secondary"
                        size="sm"
                        leadingIcon="science"
                        onClick={testModel}
                        disabled={testing}
                        isLoading={testing}
                        loadingLabel={t('ai_test_model_testing')}
                        className="ai-test-model-setting__btn"
                    >
                        {t('ai_test_model_btn')}
                    </OLButton>
                </div>
            </div>

            {testResult && (
                <div
                    className={
                        testResult.success
                            ? 'ai-test-model-setting__status ai-test-model-setting__status--success'
                            : 'ai-test-model-setting__status ai-test-model-setting__status--error'
                    }
                >
                    <MaterialIcon
                        type={testResult.success ? 'check_circle' : 'error'}
                    />
                    <span>{testResult.message}</span>
                </div>
            )}
        </div>
    )
}