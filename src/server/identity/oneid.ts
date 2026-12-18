import { IdentityError, type IdentityProvider } from "./types";

/**
 * Заглушка OneID: интерфейс готов, интеграция появится после доступа к API.
 * В UI кнопка показывается с пометкой «скоро», пока available === false.
 */
export const oneIdProvider: IdentityProvider<{ code: string }> = {
  id: "oneid",
  available: false,
  async verify() {
    throw new IdentityError("provider_unavailable");
  },
};
