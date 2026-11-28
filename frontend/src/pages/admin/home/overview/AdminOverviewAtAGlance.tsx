import {
  faBan,
  faBell,
  faClock,
  faComputer,
  faGauge,
  faServer,
  faTriangleExclamation,
  faWallet,
} from '@fortawesome/free-solid-svg-icons';
import type { MantineColor } from '@mantine/core';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import getAdminActivity from '@/api/admin/getAdminActivity.ts';
import getAdminAlerts from '@/api/admin/alerts/getAdminAlerts.ts';
import getBillingBalances from '@/api/admin/billing/getBillingBalances.ts';
import getBillingPricing from '@/api/admin/billing/getBillingPricing.ts';
import getBillingTransactions from '@/api/admin/billing/getBillingTransactions.ts';
import getNodeCapacities from '@/api/admin/nodes/getNodeCapacities.ts';
import getNodes from '@/api/admin/nodes/getNodes.ts';
import getServers from '@/api/admin/servers/getServers.ts';
import { AdminCan } from '@/elements/Can.tsx';
import Badge from '@/elements/data-display/Badge.tsx';
import NodeCapacityBar from '@/elements/data-display/NodeCapacityBar.tsx';
import StatCard from '@/elements/data-display/StatCard.tsx';
import TableLink from '@/elements/data-display/TableLink.tsx';
import TitleCard from '@/elements/data-display/TitleCard.tsx';
import FormattedTimestamp from '@/elements/time/FormattedTimestamp.tsx';
import Text from '@/elements/typography/Text.tsx';
import {
  getNodeDeploymentState,
  getNodeDeploymentUsage,
  nodeDeploymentStateInfo,
} from '@/lib/domain/node.ts';
import { serverAlertKindColor } from '@/lib/domain/server.ts';
import { queryKeys } from '@/lib/queryKeys.ts';
import { useResource } from '@/plugins/resource/useResource.ts';

/**
 * "At a glance" dashboard for the admin home page. Every section reuses an
 * endpoint that already exists — nodes + capacities, admin servers, crash
 * alerts, billing balances/transactions/pricing, and the admin activity log
 * — so no new backend was needed.
 *
 * Two honest limits, shown in the UI rather than papered over:
 * - The admin servers endpoint carries no live power state (running /
 *   offline comes from the per-server websocket, not the list API), so the
 *   stats below count totals, suspended servers and installs that failed
 *   instead of pretending to know how many servers are running. The recent
 *   crash/offline alerts are the live signal for what is actually down.
 * - The servers page is capped at the first 100 servers; the count shown
 *   is the API total, the breakdowns cover only the loaded page.
 *
 * Every query is `silent`, so a section whose endpoint is unavailable (for
 * example billing when it is disabled, or an endpoint the admin cannot
 * read) degrades to a short note instead of error toasts or a broken page.
 */
export default function AdminOverviewAtAGlance() {
  const { data: capacities, loading: capacitiesLoading } = useResource({
    queryKey: queryKeys.admin.nodes.capacities(),
    queryFn: getNodeCapacities,
    silent: true,
  });

  const { data: nodes, loading: nodesLoading } = useResource({
    queryKey: [...queryKeys.admin.nodes.all(), 'at-a-glance'],
    queryFn: async () => {
      const all = [];
      let page = 1;

      for (;;) {
        const result = await getNodes(page);
        all.push(...result.data);
        if (page * result.perPage >= result.total) break;
        page += 1;
      }

      return all;
    },
    silent: true,
  });

  const {
    data: serversPage,
    loading: serversLoading,
    error: serversError,
  } = useResource({
    queryKey: [...queryKeys.admin.servers.all(), 'at-a-glance'],
    queryFn: () => getServers(1, undefined, 100),
    silent: true,
  });

  const { data: alertsPage, loading: alertsLoading, error: alertsError } = useResource({
    queryKey: [...queryKeys.admin.alerts.all(), 'at-a-glance'],
    queryFn: () => getAdminAlerts(1, undefined, 5),
    silent: true,
  });

  const { data: pricing, loading: pricingLoading, error: pricingError } = useResource({
    queryKey: ['admin', 'billing', 'pricing', 'at-a-glance'],
    queryFn: getBillingPricing,
    silent: true,
  });

  const { data: transactionsPage, loading: transactionsLoading } = useResource({
    queryKey: ['admin', 'billing', 'transactions', 'at-a-glance'],
    queryFn: () => getBillingTransactions(1, undefined, 5),
    silent: true,
  });

  const { data: balancesPage } = useResource({
    queryKey: ['admin', 'billing', 'balances', 'at-a-glance'],
    queryFn: () => getBillingBalances(1, undefined, 25),
    silent: true,
  });

  const { data: activityPage, loading: activityLoading, error: activityError } = useResource({
    queryKey: queryKeys.admin.activity.all(null),
    queryFn: () => getAdminActivity(null, 1, undefined, 5),
    silent: true,
  });

  const servers = serversPage?.data ?? [];
  const suspendedCount = servers.filter((server) => server.isSuspended).length;
  const failedCount = servers.filter(
    (server) => server.status === 'install_failed' || server.status === 'backup_restore_failed',
  ).length;
  const transferringCount = servers.filter((server) => server.isTransferring).length;
  const attentionCount = failedCount + transferringCount;
  const negativeBalances = (balancesPage?.data ?? []).filter((row) => row.balance_credits < 0).length;

  const transactionColor = (kind: string): MantineColor => {
    switch (kind) {
      case 'purchase':
        return 'green';
      case 'charge':
        return 'red';
      case 'refund':
        return 'orange';
      default:
        return 'gray';
    }
  };

  return (
    <>
      <TitleCard title='At a Glance' icon={faGauge} className='mt-4'>
        <div className='grid grid-cols-2 xl:grid-cols-4 gap-4'>
          <StatCard
            icon={faServer}
            value={serversPage ? serversPage.total.toString() : '–'}
            label='Servers'
            loading={serversLoading}
          />
          <StatCard
            icon={faComputer}
            value={nodes ? nodes.length.toString() : '–'}
            label='Nodes'
            loading={nodesLoading}
          />
          <StatCard
            icon={faBan}
            value={suspendedCount.toString()}
            label='Suspended servers'
            loading={serversLoading}
            valueColor={suspendedCount > 0 ? 'red' : undefined}
          />
          <StatCard
            icon={faTriangleExclamation}
            value={attentionCount.toString()}
            label='Needing attention'
            details={
              serversPage && serversPage.total > servers.length
                ? `first ${servers.length} of ${serversPage.total}`
                : undefined
            }
            loading={serversLoading}
            valueColor={attentionCount > 0 ? 'red' : undefined}
          />
        </div>
        <Text size='xs' c='dimmed' className='mt-3'>
          Needing attention counts failed installs and servers being transferred. Live running/offline state is not
          in the admin servers list — recent crash and offline alerts below are the live signal for what is down.
        </Text>
        {serversError && (
          <Text size='sm' c='red' className='mt-2'>
            Server list could not be loaded.
          </Text>
        )}
      </TitleCard>

      <div className='grid xl:grid-cols-2 gap-4 mt-4'>
        <AdminCan action='nodes.read'>
          <TitleCard
            title='Node Capacity'
            icon={faComputer}
            rightSection={<TableLink to='/admin/nodes'>View nodes</TableLink>}
          >
            {nodesLoading && !nodes ? (
              <Text size='sm' c='dimmed'>
                Loading nodes…
              </Text>
            ) : !nodes || nodes.length === 0 ? (
              <Text size='sm' c='dimmed'>
                No nodes yet.
              </Text>
            ) : (
              <div className='flex flex-col gap-4'>
                {nodes.map((node) => {
                  const allocated = capacities?.[node.uuid];
                  const usage = allocated ? getNodeDeploymentUsage(node, allocated) : null;
                  const state = getNodeDeploymentState(node, allocated);
                  const stateInfo = nodeDeploymentStateInfo[state];

                  return (
                    <div key={node.uuid} className='flex flex-col gap-2'>
                      <div className='flex gap-2 items-center flex-wrap'>
                        <TableLink to={`/admin/nodes/${node.uuid}`}>{node.name}</TableLink>
                        <Badge color={stateInfo.badgeColor as MantineColor} variant='light'>
                          {stateInfo.label()}
                        </Badge>
                      </div>
                      {usage ? (
                        <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
                          <NodeCapacityBar label='Memory' usedMb={usage.memory.used} limitMb={usage.memory.limit} />
                          <NodeCapacityBar label='Disk' usedMb={usage.disk.used} limitMb={usage.disk.limit} />
                        </div>
                      ) : (
                        capacitiesLoading && (
                          <Text size='sm' c='dimmed'>
                            Loading capacity…
                          </Text>
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </TitleCard>
        </AdminCan>

        <TitleCard
          title='Recent Alerts'
          icon={faBell}
          rightSection={<TableLink to='/admin/notifications'>View all alerts</TableLink>}
        >
          {alertsLoading && !alertsPage ? (
            <Text size='sm' c='dimmed'>
              Loading alerts…
            </Text>
          ) : alertsError ? (
            <Text size='sm' c='red'>
              Alerts could not be loaded.
            </Text>
          ) : !alertsPage || alertsPage.data.length === 0 ? (
            <Text size='sm' c='dimmed'>
              No crash, offline or recovery alerts yet — new alerts will appear here.
            </Text>
          ) : (
            <div className='flex flex-col gap-2'>
              {alertsPage.data.map((alert) => (
                <div
                  key={alert.uuid}
                  className='rounded-md border border-(--mantine-color-default-border) px-3 py-2'
                >
                  <div className='flex flex-wrap items-center gap-2'>
                    <span
                      className={`size-2 shrink-0 rounded-full bg-server-status-${alert.kind === 'crashed' ? 'crashed' : alert.kind === 'offline' ? 'offline' : 'running'}`}
                      aria-hidden
                    />
                    <Badge size='sm' variant='light' color={serverAlertKindColor(alert.kind)}>
                      {alert.kind}
                    </Badge>
                    <TableLink to={`/admin/servers/${alert.serverUuid}`}>{alert.serverName}</TableLink>
                    <FormattedTimestamp timestamp={alert.detectedAt} />
                    {alert.oomKilled && (
                      <Badge size='xs' variant='light' color='red'>
                        OOM
                      </Badge>
                    )}
                    {alert.exitCode !== null && (
                      <Text size='sm' c='dimmed'>
                        exit {alert.exitCode}
                      </Text>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </TitleCard>
      </div>

      <div className='grid xl:grid-cols-2 gap-4 mt-4'>
        <TitleCard
          title='Billing'
          icon={faWallet}
          rightSection={<TableLink to='/admin/billing'>View billing</TableLink>}
        >
          {pricingLoading && !pricing ? (
            <Text size='sm' c='dimmed'>
              Loading billing…
            </Text>
          ) : pricingError || !pricing ? (
            <Text size='sm' c='dimmed'>
              Billing is not available on this panel.
            </Text>
          ) : (
            <div className='flex flex-col gap-3'>
              <div className='flex flex-wrap items-center gap-2'>
                <Badge color={pricing.enabled ? 'green' : 'gray'} variant='light'>
                  {pricing.enabled ? 'Enabled' : 'Disabled'}
                </Badge>
                <Text size='sm'>
                  {pricing.price_per_gb_ram_per_hour_credits} credits / GB RAM / hour · {pricing.currency}
                </Text>
              </div>
              {balancesPage && (
                <Text size='sm'>
                  Accounts with a negative balance: {negativeBalances}
                  {balancesPage.total > balancesPage.data.length &&
                    ` (first ${balancesPage.data.length} of ${balancesPage.total} accounts)`}
                </Text>
              )}
              {transactionsLoading && !transactionsPage ? (
                <Text size='sm' c='dimmed'>
                  Loading transactions…
                </Text>
              ) : transactionsPage && transactionsPage.data.length > 0 ? (
                <div className='flex flex-col gap-2'>
                  {transactionsPage.data.map((tx) => (
                    <div key={tx.uuid} className='flex flex-wrap items-center gap-2 text-sm'>
                      <Badge size='xs' variant='light' color={transactionColor(tx.kind)}>
                        {tx.kind}
                      </Badge>
                      <Text size='sm' fw={600}>
                        {tx.amount_credits} credits
                      </Text>
                      {(tx.description || tx.reference) && (
                        <Text size='sm' c='dimmed'>
                          {tx.description || tx.reference}
                        </Text>
                      )}
                      <FormattedTimestamp timestamp={tx.created} />
                    </div>
                  ))}
                </div>
              ) : (
                <Text size='sm' c='dimmed'>
                  No billing transactions yet.
                </Text>
              )}
            </div>
          )}
        </TitleCard>

        <TitleCard
          title='Recent Activity'
          icon={faClock}
          rightSection={<TableLink to='/admin/activity'>View all activity</TableLink>}
        >
          {activityLoading && !activityPage ? (
            <Text size='sm' c='dimmed'>
              Loading activity…
            </Text>
          ) : activityError ? (
            <Text size='sm' c='red'>
              Activity could not be loaded.
            </Text>
          ) : !activityPage || activityPage.data.length === 0 ? (
            <Text size='sm' c='dimmed'>
              No recent activity.
            </Text>
          ) : (
            <div className='flex flex-col gap-2'>
              {activityPage.data.map((activity, index) => (
                <div key={`${activity.created.toISOString()}-${index}`} className='flex flex-wrap items-center gap-2'>
                  <FontAwesomeIcon icon={faClock} className='text-(--mantine-color-dimmed)' size='sm' />
                  <Text size='sm' className='font-mono'>
                    {activity.event}
                  </Text>
                  <Text size='sm' c='dimmed'>
                    {activity.user?.username ?? 'System'}
                  </Text>
                  <FormattedTimestamp timestamp={activity.created} />
                </div>
              ))}
            </div>
          )}
        </TitleCard>
      </div>
    </>
  );
}
