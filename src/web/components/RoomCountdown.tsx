import { useEffect, useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "../locale-context.ts";

// Only the server closes a table. Recompute after background timer throttling.
// Стол закрывает сервер. После паузы в фоновой вкладке пересчитываем остаток.
export function RoomCountdown({ deadline }: { deadline: number }): ReactElement {
    const { t } = useTranslation();
    const [now, setNow] = useState(Date.now);

    useEffect(() => {
        function tick(): void {
            const time = Date.now();
            setNow(time);
            if (time >= deadline) window.clearInterval(timer);
        }

        const timer = window.setInterval(tick, 1000);
        tick();
        document.addEventListener("visibilitychange", tick);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener("visibilitychange", tick);
        };
    }, [deadline]);

    const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
    const clock = String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
    return (<span className="room-countdown">{t("roomCloses")} <strong role="timer">{clock}</strong></span>);
}
