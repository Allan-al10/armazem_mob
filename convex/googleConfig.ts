/**
 * Configuração do Google lida uma única vez por deployment. O mesmo valor é
 * usado para registrar o provider e para informar ao app se o botão pode
 * aparecer habilitado, evitando divergência entre os dois.
 */
export const googleClientId = process.env.AUTH_GOOGLE_ID;
export const googleClientSecret = process.env.AUTH_GOOGLE_SECRET;
export const googleEnabled = Boolean(googleClientId && googleClientSecret);
