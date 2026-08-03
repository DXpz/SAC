/**
 * Context para compartir opciones de agentes entre Layout (FilterBar global)
 * y los paneles (SupervisorPanel, AdminPanel) que cargan la lista de agentes.
 */

import React, { createContext, useContext, useState, useCallback } from 'react';

export interface AgentOption {
  value: string;
  label: string;
}

interface AgentOptionsContextType {
  options: AgentOption[];
  setOptions: (opts: AgentOption[]) => void;
}

const AgentOptionsContext = createContext<AgentOptionsContextType>({
  options: [{ value: 'todos', label: 'Todos los agentes' }],
  setOptions: () => {},
});

export const useAgentOptions = () => useContext(AgentOptionsContext);

export const AgentOptionsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [options, setOptionsState] = useState<AgentOption[]>([
    { value: 'todos', label: 'Todos los agentes' },
  ]);
  const setOptions = useCallback((opts: AgentOption[]) => setOptionsState(opts), []);
  return (
    <AgentOptionsContext.Provider value={{ options, setOptions }}>
      {children}
    </AgentOptionsContext.Provider>
  );
};
