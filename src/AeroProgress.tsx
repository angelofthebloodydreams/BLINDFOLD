export function AeroProgress({label, percent, description, paused}: {
  label: string; percent?: number; description?: string; paused: boolean;
}) {
  return <div className="scan-progress" role="progressbar" aria-label={label}
    aria-valuenow={percent} aria-valuetext={description} data-paused={paused}
    data-indeterminate={percent === undefined}>
    <div className="scan-progress-fill" style={percent === undefined ? undefined : {width: percent + '%'}}/>
  </div>;
}
