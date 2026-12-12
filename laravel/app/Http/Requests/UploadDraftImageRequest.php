<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UploadDraftImageRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return $this->user() !== null;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, array<mixed>>
     */
    public function rules(): array
    {
        $image = ['bail', 'image', 'mimes:jpg,jpeg,png,webp', 'max:5120', 'dimensions:min_width=200,min_height=200,max_width=8000,max_height=8000'];

        return [
            'lock_version' => ['required', 'integer', 'min:1'],
            'level_code' => ['required', Rule::in(['1', '2', '3'])],
            'image' => ['bail', 'required_without:images', 'prohibits:images', ...$image],
            'image_count' => ['required_with:images', 'integer', 'between:1,4'],
            'images' => ['bail', 'required_without:image', 'array', 'list', 'min:1', 'max:4', 'size:'.$this->integer('image_count')],
            'images.*' => ['required', ...$image],
        ];
    }
}
