import React, { useEffect } from 'react'
import type { ConnectionStatus } from './types'
import { useSocketManager } from './use-socket-manager'
import {
  ActionButton,
  ConnectionBadge,
  DiagnosticItem,
  ErrorAlert,
} from './diagnostic-component'
import { Card, CardContent } from '@/shared/components/ui/card'
import AppIcon, { type AppIconName } from '@/shared/components/app-icon'
import OLFormCheckbox from '@/shared/components/ol/ol-form-checkbox'
import { CopyToClipboard } from '@/shared/components/copy-to-clipboard'
import { useTranslation, type TFunction } from 'react-i18next'

type NetworkInformation = {
  downlink: number
  effectiveType: string
  rtt: number
  saveData: boolean
  type: string
}

const navigatorInfo = (t: TFunction): string[] => {
  if (!('connection' in navigator)) {
    return [t('socket_diagnostics_network_api_unsupported')]
  }

  const connection = navigator.connection as NetworkInformation

  return [
    t('socket_diagnostics_downlink', { value: connection.downlink }),
    t('socket_diagnostics_effective_type', { value: connection.effectiveType }),
    t('socket_diagnostics_round_trip_time', { value: connection.rtt }),
    t('socket_diagnostics_save_data', {
      value: t(
        connection.saveData
          ? 'socket_diagnostics_enabled'
          : 'socket_diagnostics_disabled'
      ),
    }),
    t('socket_diagnostics_platform', { value: navigator.platform }),
    // @ts-ignore
    t('socket_diagnostics_device_memory', {
      value: navigator.deviceMemory ?? '-',
    }),
    t('socket_diagnostics_hardware_concurrency', {
      value: navigator.hardwareConcurrency,
    }),
  ]
}

const useCurrentTime = () => {
  const [, setTime] = React.useState(new Date())
  useEffect(() => {
    const interval = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(interval)
  }, [])
}

type DiagnosticProps = {
  icon: AppIconName
  label: string
  text: string[]
  type?: 'success' | 'danger'
}

export const SocketDiagnostics = () => {
  const { t, i18n } = useTranslation()
  const {
    socketState,
    debugInfo,
    disconnectSocket,
    forceReconnect,
    socket,
    autoping,
    setAutoping,
  } = useSocketManager()
  useCurrentTime()

  const now = new Date()

  const getConnectionState = (): ConnectionStatus => {
    if (socketState.connected) return 'connected'
    if (socketState.connecting) return 'connecting'
    return 'disconnected'
  }

  const lastReceivedS = debugInfo.lastReceived
    ? Math.round((now.getTime() - debugInfo.lastReceived) / 1000)
    : null

  const isLate =
    !!debugInfo.unansweredSince &&
    now.getTime() - debugInfo.unansweredSince >= 3000

  const formatUtcTime = (date: Date) =>
    `${date.toLocaleString(i18n.resolvedLanguage, {
      dateStyle: 'medium',
      timeStyle: 'medium',
      timeZone: 'UTC',
    })} UTC`

  const diagnosticProps: DiagnosticProps[] = [
    {
      icon: 'network_ping',
      label: t('socket_diagnostics_ping_count'),
      text: [
        `${debugInfo.received} / ${debugInfo.sent}`,
        lastReceivedS !== null
          ? t('socket_diagnostics_last_received', { count: lastReceivedS })
          : null,
      ].filter(Boolean) as string[],
      type: isLate === null ? undefined : isLate ? 'danger' : 'success',
    },
    {
      icon: 'schedule',
      label: t('socket_diagnostics_latency'),
      text: [
        debugInfo.latency
          ? t('socket_diagnostics_latency_value', {
              value: debugInfo.latency,
              max: debugInfo.maxLatency,
            })
          : '-',
      ],
      type: debugInfo.latency && debugInfo.latency < 450 ? 'success' : 'danger',
    },
    {
      icon: 'difference',
      label: t('socket_diagnostics_clock_delta'),
      text: [
        debugInfo.clockDelta === null
          ? '-'
          : t('socket_diagnostics_seconds', {
              count: Math.round(debugInfo.clockDelta / 1000),
            }),
      ],
      type:
        debugInfo.clockDelta !== null && Math.abs(debugInfo.clockDelta) < 1500
          ? 'success'
          : 'danger',
    },
    {
      icon: 'signal_cellular_alt',
      label: t('socket_diagnostics_online'),
      text: [
        debugInfo.onLine === null
          ? '-'
          : t(
              debugInfo.onLine
                ? 'socket_diagnostics_status_online'
                : 'socket_diagnostics_status_offline'
            ),
      ],
      type: debugInfo.onLine ? 'success' : 'danger',
    },
    {
      icon: 'schedule',
      label: t('socket_diagnostics_current_time'),
      text: [formatUtcTime(now)],
    },
    {
      icon: 'hourglass',
      label: t('socket_diagnostics_connection_time'),
      text: [
        debugInfo.client?.connectedAt
          ? t('socket_diagnostics_connection_time_value', {
              time: formatUtcTime(new Date(debugInfo.client.connectedAt)),
              count: Math.round(
                (Date.now() - debugInfo.client.connectedAt) / 1000
              ),
            })
          : '-',
      ],
    },
    {
      icon: 'local_shipping',
      label: t('socket_diagnostics_transport'),
      text: [socket?.socket.transport?.name ?? '-'],
    },
    {
      icon: 'badge',
      label: t('socket_diagnostics_client_public_id'),
      text: [debugInfo.client?.publicId ?? '-'],
    },
    {
      icon: 'pin',
      label: t('socket_diagnostics_ip_address'),
      text: [debugInfo.client?.remoteIp ?? '-'],
    },
    {
      icon: 'web',
      label: t('socket_diagnostics_user_agent'),
      text: [debugInfo.client?.userAgent ?? '-'],
    },
    {
      icon: 'directions_boat',
      label: t('socket_diagnostics_navigator_info'),
      text: navigatorInfo(t),
    },
  ]

  const diagnosticItems = diagnosticProps.map(item => (
    <DiagnosticItem
      key={item.label}
      icon={item.icon}
      label={item.label}
      value={item.text.map((t, i) => (
        <div key={i}>{t}</div>
      ))}
      type={item.type}
    />
  ))
  const cutAtIndex = 6
  const leftItems = diagnosticItems.slice(0, cutAtIndex)
  const rightItems = diagnosticItems.slice(cutAtIndex)

  const localizedError = socketState.lastError.startsWith('Disconnected: ')
    ? t('socket_diagnostics_disconnected_reason', {
        reason: socketState.lastError.slice('Disconnected: '.length),
      })
    : socketState.lastError.startsWith('Connection error: ')
      ? t('socket_diagnostics_connection_error', {
          message: socketState.lastError.slice('Connection error: '.length),
        })
      : socketState.lastError === 'Manually disconnected'
        ? t('socket_diagnostics_manually_disconnected')
        : socketState.lastError

  return (
    <div className="tw:mx-auto tw:w-full tw:max-w-6xl tw:px-4">
      <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-3">
        <h1 className="tw:text-2xl tw:font-semibold tw:tracking-tight">
          {t('socket_diagnostics_title')}
        </h1>
        <ConnectionBadge state={getConnectionState()} />
      </div>
      <div className="tw:mt-3 tw:flex tw:flex-wrap tw:items-center tw:gap-4">
        <ActionButton
          label={t('socket_diagnostics_reconnect')}
          icon="refresh"
          onClick={forceReconnect}
        />
        <ActionButton
          label={t('socket_diagnostics_disconnect')}
          icon="close"
          onClick={disconnectSocket}
          disabled={!socketState.connected}
          variant="secondary"
        />
        <OLFormCheckbox
          className="tw:w-auto"
          label={t('socket_diagnostics_auto_ping')}
          id="autoping"
          checked={autoping}
          onChange={e => setAutoping(e.target.checked)}
        />
      </div>

      {localizedError && <ErrorAlert message={localizedError} />}

      <Card className="tw:mt-3">
        <CardContent className="tw:p-4">
          <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-x-4 tw:gap-y-1">
            <h2 className="tw:flex tw:items-center tw:gap-2 tw:text-lg tw:font-medium">
              <AppIcon name="speed" />
              {t('socket_diagnostics_connection_stats')}
            </h2>
            <div className="tw:ms-auto">
              <CopyToClipboard
                content={diagnosticProps
                  .map(item => [`${item.label}:`, ...item.text].join('\n'))
                  .join('\n\n')}
                tooltipId="copy-debug-info"
                kind="text"
              />
            </div>
          </div>
          <div className="tw:grid tw:gap-4 tw:md:grid-cols-2">
            <div>{leftItems}</div>
            <div>{rightItems}</div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
