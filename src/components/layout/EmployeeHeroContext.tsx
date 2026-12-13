import React, { createContext, useContext, useMemo, useState } from 'react';

interface EmployeeShellHeroContextValue {
  hasCustomHero: boolean;
  setHasCustomHero: React.Dispatch<React.SetStateAction<boolean>>;
}

const EmployeeShellHeroContext = createContext<EmployeeShellHeroContextValue | null>(null);

export function EmployeeShellHeroProvider({ children }: { children: React.ReactNode }) {
  const [hasCustomHero, setHasCustomHero] = useState(false);

  const value = useMemo(
    () => ({ hasCustomHero, setHasCustomHero }),
    [hasCustomHero]
  );

  return (
    <EmployeeShellHeroContext.Provider value={value}>
      {children}
    </EmployeeShellHeroContext.Provider>
  );
}

export function useEmployeeShellHero() {
  return useContext(EmployeeShellHeroContext);
}
