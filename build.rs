fn main() {
    // El .exe incrusta web/dist/index.html. Si falta, explica como generarlo en vez de
    // fallar con un error de include_str! dificil de entender.
    println!("cargo:rerun-if-changed=web/dist/index.html");
    if !std::path::Path::new("web/dist/index.html").exists() {
        panic!("Falta web/dist/index.html. Ejecuta dentro de web/:  npm install && npm run build");
    }

    // Icono y nombre del .exe (lo que se ve en el Explorador y en la barra de tareas).
    println!("cargo:rerun-if-changed=assets/icon.ico");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let mut res = winresource::WindowsResource::new();
        res.set_icon("assets/icon.ico");
        res.set("ProductName", "LoL Remote");
        res.set("FileDescription", "LoL Remote");
        if let Err(e) = res.compile() {
            // Sin icono el programa funciona igual: avisar, no romper la compilacion.
            println!("cargo:warning=No se pudo incrustar el icono: {e}");
        }
    }
}
