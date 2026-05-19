import React, { useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useAiConfig } from '@/features/schema-panel/hooks/use-ai-config'
import { postJSON, FetchError } from '@/infrastructure/fetch-json'
import getMeta from '@/utils/meta'
import OLButton from '@/shared/components/ol/ol-button'
import MaterialIcon from '@/shared/components/material-icon'

interface TestModelResponse {
    ok: boolean
    model: string
    elapsedMs: number
}

export default function AiTestModelSetting() {
    const { t } = useTranslation()
    const { apiKey, model, baseUrl } = useAiConfig()

    const [testing, setTesting] = useState(false)
    const [testResult, setTestResult] = useState<{
        success: boolean
        message: string
    } | null>(null)

    const testModel = useCallback(async () => {
        if (!model) {
            setTestResult({
                success: false,
                message: t('ai_test_model_no_config'),
            })
            return
        }

        setTesting(true)
        setTestResult(null)

        try {
            const projectId = getMeta('ol-project_id')
            const response = await postJSON<TestModelResponse>(
                `/project/${projectId}/ai/test-model`,
                {
                    body: {
                        aiConfig: {
                            model,
                            baseUrl,
                            apiKey: apiKey ?? undefined,
                        },
                    },
                },
            )

            setTestResult({
                success: response.ok,
                message: t('ai_test_model_success', {
                    model: response.model,
                    time: response.elapsedMs.toString(),
                }),
            })
        } catch (error) {
            const providerMessage =
                error instanceof FetchError && typeof error.data?.error === 'string'
                    ? error.data.error
                    : undefined
            const errorMessage =
                providerMessage ||
                (error instanceof Error ? error.message : undefined)
            setTestResult({
                success: false,
                message: errorMessage
                    ? t('ai_test_model_failed_error', { error: errorMessage })
                    : t('ai_test_model_failed_unknown'),
            })
        } finally {
            setTesting(false)
        }
    }, [apiKey, baseUrl, model, t])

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
