fn main() {
    if let Err(error) = source_explainer::cli::run(std::env::args().skip(1).collect()) {
        eprintln!("{error}");
        std::process::exit(1);
    }
}
