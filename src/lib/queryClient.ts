// src/lib/queryClient.ts
// Singleton do QueryClient — exportado para que código puro (ex: debugStore)
// possa chamar invalidateQueries() sem depender do contexto React.
import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 1000 * 60 * 5, retry: false },
  },
});
