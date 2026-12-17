/*
 * Codeyzer Pass: Chrome köprüsünün soketine bağlanan sürecin kimlik bilgisi (Linux; codeyzer-linux.node). Node bağlantının
 * karşı ucunu vermez; uygulama bununla bağlananın paketteki setgid köprü programı olduğunu denetler (desktop/linux/kopru.c,
 * desktop/src/linux/bridgePeer.ts; inceleme bulgusu H23). N-API ile derlenir, Electron sürümüne bağlı değildir
 * (desktop/derleme/build.mjs).
 */
#define _GNU_SOURCE
#include <node_api.h>
#include <sys/socket.h>

/* peerCredentials(fd): bağlanma anındaki { pid, uid, gid } (gid: etkin grup); okunamazsa undefined. */
static napi_value peer_credentials(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_value result;
  napi_get_undefined(env, &result);
  int32_t fd;
  if (napi_get_cb_info(env, info, &argc, argv, NULL, NULL) != napi_ok || argc < 1 || napi_get_value_int32(env, argv[0], &fd) != napi_ok) {
    return result;
  }
  struct ucred credentials;
  socklen_t length = sizeof credentials;
  if (fd < 0 || getsockopt(fd, SOL_SOCKET, SO_PEERCRED, &credentials, &length) != 0 || length != sizeof credentials) return result;
  napi_value object, pid, uid, gid;
  if (napi_create_object(env, &object) != napi_ok || napi_create_int32(env, credentials.pid, &pid) != napi_ok ||
      napi_create_uint32(env, credentials.uid, &uid) != napi_ok || napi_create_uint32(env, credentials.gid, &gid) != napi_ok ||
      napi_set_named_property(env, object, "pid", pid) != napi_ok || napi_set_named_property(env, object, "uid", uid) != napi_ok ||
      napi_set_named_property(env, object, "gid", gid) != napi_ok) {
    return result;
  }
  return object;
}

NAPI_MODULE_INIT() {
  napi_value function;
  if (napi_create_function(env, "peerCredentials", NAPI_AUTO_LENGTH, peer_credentials, NULL, &function) != napi_ok) return NULL;
  if (napi_set_named_property(env, exports, "peerCredentials", function) != napi_ok) return NULL;
  return exports;
}
