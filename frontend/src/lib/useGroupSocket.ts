"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { io } from "socket.io-client";
import { getAccessToken } from "./api";

/** Keeps a group's data live: any change made by a member refetches the group's queries. */
export function useGroupSocket(groupId: string, enabled: boolean) {
  const queryClient = useQueryClient();

  useEffect(() => {
    const token = getAccessToken();
    if (!enabled || !token) return;

    const socket = io(process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000", { auth: { token } });
    socket.on("connect", () => socket.emit("group:join", groupId));
    socket.on("group:updated", () => queryClient.invalidateQueries({ queryKey: ["group", groupId] }));
    return () => {
      socket.close();
    };
  }, [groupId, enabled, queryClient]);
}
