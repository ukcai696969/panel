import { useMemo } from 'react';
import getRecommendedNode from '@/api/admin/nodes/getRecommendedNode.ts';
import Alert from '@/elements/feedback/Alert.tsx';
import Spinner from '@/elements/feedback/Spinner.tsx';
import { useResource } from '@/plugins/resource/useResource.ts';

interface RecommendedNodeHintProps {
  memory: number;
  cpu: number;
  disk: number;
  locationUuids: string[];
  allowOverallocation: boolean;
  /** Only fetch (and render) when the smart pick is switched on. */
  enabled: boolean;
}

/**
 * Shows which node the smart picker would choose for the server being
 * created, with its reason (e.g. "Most free RAM: 12.4 GiB free"), or a
 * warning when no node in the selected locations can take the server.
 */
export default function RecommendedNodeHint({
  memory,
  cpu,
  disk,
  locationUuids,
  allowOverallocation,
  enabled,
}: RecommendedNodeHintProps) {
  const queryKey = useMemo(
    () =>
      [
        'admin',
        'nodes',
        'recommended',
        memory,
        cpu,
        disk,
        locationUuids.join(','),
        allowOverallocation,
      ] as const,
    [memory, cpu, disk, locationUuids, allowOverallocation],
  );

  const { data, loading } = useResource({
    queryKey,
    queryFn: () => getRecommendedNode({ memory, cpu, disk, locationUuids, allowOverallocation }),
    enabled: enabled && locationUuids.length > 0,
    silent: true,
  });

  if (!enabled || locationUuids.length === 0) {
    return null;
  }

  if (loading) {
    return <Spinner.Centered />;
  }

  if (!data) {
    return null;
  }

  // Plain-English literals: these keys exist only in
  // public/translations/en.json, not in translations.ts, and t() throws
  // for a missing key.
  if (!data.node) {
    return <Alert>No node in the selected locations can take this server: {data.reason ?? ''}</Alert>;
  }

  return (
    <Alert>
      Recommended node: {data.node.node.name} — {data.node.reason}
    </Alert>
  );
}
