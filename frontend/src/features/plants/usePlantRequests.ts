import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import type { PlantRequestStatus, User } from "../../shared/api/types";
import { fetchPlantRequests, fetchPlantRequestsCount } from "./api";

export type PlantRequestScope = "mine" | "school";

/**
 * Список заявок вместе со стартовым выбором вкладки.
 *
 * Ответственный учитель чаще всего приходит разбирать очередь школы. При этом
 * технически первой вкладкой всегда была «Мои заявки»: у учителя без своих
 * заявок страница выглядела пустой и «сломанной», хотя очередь школы существует.
 * Поэтому один раз после загрузки пустого списка «Мои» проверяем count очереди
 * и переключаемся на неё. Любой ручной выбор вкладки пользователя важнее
 * автоматики и больше не переопределяется.
 */
export function usePlantRequests(user: User | null, curator: boolean, status: PlantRequestStatus | "all") {
  const [scope, setScopeState] = useState<PlantRequestScope>("mine");
  const [scopeTouched, setScopeTouched] = useState(false);
  const canChooseScope = curator && user?.role !== "admin";
  const mine = user?.role !== "admin" && (!curator || scope === "mine");

  const requests = useQuery({
    queryKey: ["plant-requests", user?.id, "list", mine, status],
    queryFn: ({ signal }) => fetchPlantRequests(mine, status === "all" ? undefined : status, signal),
    enabled: !!user, networkMode: "always",
  });

  const shouldProbeSchoolQueue = !!user && canChooseScope && !scopeTouched && scope === "mine" && status === "all"
    && !requests.isFetching && !requests.isError && requests.data?.length === 0;
  const schoolQueueCount = useQuery({
    queryKey: ["plant-requests", user?.id, "school-queue-count"],
    queryFn: ({ signal }) => fetchPlantRequestsCount(false, signal),
    enabled: shouldProbeSchoolQueue, networkMode: "always", retry: 1,
  });
  const shouldOpenSchoolQueue = shouldProbeSchoolQueue && (schoolQueueCount.data ?? 0) > 0;

  useEffect(() => {
    if (shouldOpenSchoolQueue) setScopeState("school");
  }, [shouldOpenSchoolQueue]);

  const setScope = (nextScope: PlantRequestScope) => {
    setScopeTouched(true);
    setScopeState(nextScope);
  };

  return { canChooseScope, mine, requests, scope, setScope };
}
