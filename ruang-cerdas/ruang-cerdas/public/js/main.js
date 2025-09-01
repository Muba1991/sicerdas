(function(){
  // flash messages via SweetAlert2
  const s = window.__FLASH_SUCCESS__;
  const e = window.__FLASH_ERROR__;
  if (s) Swal.fire({icon:'success', title:s, timer:1400, showConfirmButton:false});
  if (e) Swal.fire({icon:'error', title:e});

  // global socket connection available for pages that need it
  window.ioConn = io();
})();
