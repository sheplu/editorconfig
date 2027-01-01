export function isPermissionError(error) {
	return error.code === 'EACCES' || error.code === 'EPERM';
}
