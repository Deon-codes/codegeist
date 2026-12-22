/** Shared error type. Kept in its own file so pure rules can be used without loading storage or accounts. */
export const fail=(message,status=400,code)=>Object.assign(new Error(message),{status,code});
