import { useCallback, useEffect, useRef, useState } from 'react';

export function useMapFullscreen(onMap: boolean) {
  const shell = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [details, setDetails] = useState(false);
  useEffect(() => {
    function sync() {
      setExpanded(document.fullscreenElement === shell.current);
    }
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const exit = useCallback(() => {
    if (document.fullscreenElement === shell.current) {
      void document.exitFullscreen().catch(() => setExpanded(document.fullscreenElement === shell.current));
    } else setExpanded(false);
  }, []);
  useEffect(() => {
    if (expanded && !onMap) exit();
  }, [expanded, onMap, exit]);

  async function toggle() {
    if (expanded) return exit();
    const target = shell.current;
    if (!target) return;
    setDetails(false);
    if (document.fullscreenEnabled && target.requestFullscreen) {
      try {
        await target.requestFullscreen();
        return;
      } catch {
        // An embedded or restricted browser may only allow filling the current tab.
      }
    }
    setExpanded(true);
  }
  return { shell, expanded: expanded && onMap, details, setDetails, toggle, exit };
}
