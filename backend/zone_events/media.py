from config.images import clean_image_variants


def prepare_attachment(source):
    return clean_image_variants(source, (1280, 384))
